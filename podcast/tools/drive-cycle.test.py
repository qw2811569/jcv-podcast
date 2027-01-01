import sys
sys.dont_write_bytecode = True
# JP-23 safety: never reach the real Drive credentials or Google from tests. The Mac that
# runs these tests holds the production OAuth file under the real HOME.
import os as _os, tempfile as _tempfile
_os.environ['HOME'] = _tempfile.mkdtemp(prefix='jp23-test-home-')
import configparser
import contextlib
import io
import datetime, hashlib, importlib.util, json, os, subprocess, tempfile, unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('drive_cycle', Path(__file__).with_name('drive-cycle.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
m.DRIVE_API_BASE = 'http://127.0.0.1:9'  # JP-23: loopback only, never Google


class CertificateAlert(unittest.TestCase):
    def test_wrapped_certificate_failure_reaches_feed_notification(self):
        import ssl
        import urllib.error
        api = m.api_module()
        http = api.Http()
        failure = urllib.error.URLError(ssl.SSLCertVerificationError('private-detail'))
        with patch.object(http.opener, 'open', side_effect=failure), self.assertRaises(api.Transport) as err:
            http.request('GET', 'https://fixture.invalid/')
        self.assertEqual(str(err.exception), 'CERTIFICATE_VERIFY_FAILED')

    def test_bad_marker_config_preserves_transport_failure(self):
        api = m.api_module()
        http = api.Http()
        with tempfile.TemporaryDirectory() as tmp:
            lib = Path(tmp)
            (lib / 'pinned_python.py').write_bytes(Path(api.__file__).with_name('pinned_python.py').read_bytes())
            with patch.object(api, '__file__', str(lib / 'drive_api_uploader.py')), \
                    patch.object(http.opener, 'open', side_effect=TimeoutError('private-detail')):
                for config in (None, '{}', 'broken'):
                    if config is not None:
                        (lib / 'pinned-python.json').write_text(config)
                    with self.subTest(config=config):
                        with self.assertRaises(api.Transport) as err:
                            http.request('GET', 'https://fixture.invalid/')
                        self.assertEqual(str(err.exception), 'TimeoutError: TLS_CHECK_FAILED')

    def test_shared_markers_and_unreadable_config(self):
        reason = 'transport certificate verify failed private-detail'
        stopped = {'stage': 'prepare', 'reason': reason}
        self.assertEqual(m.google_reason(reason), 'CERTIFICATE_VERIFY_FAILED')
        self.assertEqual(m.stop_reason_code(stopped), 'CERTIFICATE_VERIFY_FAILED')
        with patch.object(Path, 'read_text', side_effect=OSError('missing')):
            self.assertIsNone(m.google_reason('CERTIFICATE_VERIFY_FAILED'))
            self.assertEqual(m.stop_reason_code({'stage': 'prepare', 'reason': 'CERTIFICATE_VERIFY_FAILED'}),
                             'PREPARATION_STOPPED')

    def test_drive_read_certificate_survives_text_only_alerts(self):
        api = m.api_module()
        reader = m.ApiReader.__new__(m.ApiReader)

        def read():
            raise api.Stop('DRIVE_READ_FAILED', 'transport CERTIFICATE_VERIFY_FAILED private-detail')

        with self.assertRaises(ValueError) as err:
            reader.call(read)
        self.assertEqual(str(err.exception), 'DRIVE_API_DRIVE_READ_FAILED: CERTIFICATE_VERIFY_FAILED')
        self.assertTrue(m.temporary_read(err.exception, 'method_preflight'))

    def test_prepare_certificate_survives_stop_redaction(self):
        stopped = {'stage': 'prepare', 'reason': 'ValueError: CERTIFICATE_VERIFY_FAILED private-detail'}
        self.assertEqual(m.stop_reason_code(stopped), 'CERTIFICATE_VERIFY_FAILED')

    def test_certificate_detail_survives_upload_and_stop_code(self):
        api = m.api_module()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest = root / 'manifest.json'
            manifest.write_bytes(b'{}')
            ready = {'manifest': str(manifest), 'manifest_sha256': m.sha256(b'{}'), 'run': tmp, 'episode': 'ep86'}

            def upload(plan, receipt, log):
                stop = api.Stop('DRIVE_READ_FAILED', 'transport CERTIFICATE_VERIFY_FAILED private-detail')
                receipt.write_text(json.dumps(api.stopped_receipt(stop)))
                return 2

            with patch.object(m, 'finalize_manifest', return_value=(str(manifest), ready['manifest_sha256'])), \
                    patch.object(m, 'api_upload_manifest', return_value={'files': []}), \
                    patch.object(m, 'run_api_uploader', side_effect=upload):
                result = m.api_upload(ready)
            self.assertEqual(result['reason'], 'DRIVE_API_NOT_WRITTEN')
            state = {'status': 'STOPPED', 'stage': 'upload', 'upload': result, 'date': '2027-01-01',
                     'slot': 'fri', 'feed_number': 2, 'episode': 'ep86'}
            with patch.object(m, 'valid_notification_root', return_value=True), \
                    patch.object(m.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, '{}')) as sink:
                m.alert_friday_stop(state, coordination=root / 'coord', notification_root=root, runner=sink)
            body = sink.call_args.args[0][-1]
            self.assertIn('CERTIFICATE_VERIFY_FAILED', body)
            self.assertNotIn('private-detail', body)


class DevelopmentHost(unittest.TestCase):
    def test_mac_requires_owned_private_allowlist_with_matching_uuid(self):
        def output(command, **kwargs):
            if command[0] == '/bin/ls': return '-rw------- 1 user staff 99 dev-hosts.json\n'
            return '  "IOPlatformUUID" = "35416675-1234-4567-89AB-123456789ABC"'
        with tempfile.TemporaryDirectory() as tmp, patch.object(m.Path, 'home', return_value=Path(tmp)), \
                patch.object(m.platform, 'system', return_value='Darwin'), \
                patch.object(m.subprocess, 'check_output', side_effect=output):
            config = Path(tmp)/'.config/jcv-podcast/dev-hosts.json'
            config.parent.mkdir(parents=True)
            with self.assertRaisesRegex(ValueError, 'allowlist missing'):
                m.require_development_host()
            config.write_text('{"mac_io_platform_uuids": []}')
            config.chmod(0o600)
            with self.assertRaisesRegex(ValueError, 'not listed'):
                m.require_development_host()
            config.write_text('{"mac_io_platform_uuids": ["35416675-1234-4567-89ab-123456789abc"]}')
            m.require_development_host()
            with patch.object(m.subprocess, 'check_output', return_value='-rw-------+ 1 user staff file\n 0: user:extra allow write\n'):
                with self.assertRaisesRegex(ValueError, 'ACL'):
                    m.require_development_host()
            config.chmod(0o644)
            with self.assertRaisesRegex(ValueError, 'DEV_HOST_ALLOWLIST_UNSAFE'):
                m.require_development_host()
            config.rename(config.with_suffix('.real'))
            config.symlink_to(config.with_suffix('.real'))
            with self.assertRaisesRegex(ValueError, 'DEV_HOST_ALLOWLIST_UNSAFE'):
                m.require_development_host()

    def test_linux_still_requires_both_metadata_values(self):
        with patch.object(m.platform, 'system', return_value='Linux'), patch.object(m.urllib.request, 'urlopen') as open_:
            read = open_.return_value.__enter__.return_value.read
            read.side_effect = [b'jcv-code-dev', b'serious-courage-498515-g0']
            m.require_development_host()
            read.side_effect = [b'jcv-code-dev', b'other-project']
            with self.assertRaisesRegex(ValueError, 'DEVELOPMENT_HOST_REQUIRED'):
                m.require_development_host()

    def test_macos_apps_transport_uses_path_and_no_auxiliary_servers(self):
        import runpy
        module = runpy.run_path(str(Path(__file__).parent/'lib/drive-session/readonly-apps-client.py'))
        with patch.object(sys, 'platform', 'darwin'), patch('subprocess.Popen') as start, patch('selectors.DefaultSelector'):
            module['AppServer'](apps_only=True)
        self.assertEqual(start.call_args.args[0], ['codex', 'app-server', '--stdio', '-c', 'mcp_servers={}'])

    def test_usage_limit_only_retries_without_any_item_or_unknown_attempt(self):
        failure = '{"type":"turn.failed","error":{"message":"You’ve hit your usage limit"}}\n'
        for prefix, expected in [('', 'RETRYABLE'), ('{"type":"item.started"}\n', 'STOPPED'), ('unstructured\n', 'STOPPED')]:
            with self.subTest(prefix=prefix), patch.object(m, 'preflight_upload', side_effect=lambda ready: ready), tempfile.TemporaryDirectory() as d:
                last = Path(d)/'last-message.md'; last.touch()
                receipt = Path(d)/'upload-receipt.json'
                def attempt(model, ready):
                    reason = m.refusal.failed_before_upload(1, receipt, last, prefix + failure)
                    return ({'status': 'CAPACITY', 'reason': reason, 'pre_execution': True, 'external_mutations': 0}
                            if reason else {'status': 'STOPPED', 'reason': 'MODEL_OR_DRIVE_RESULT_UNKNOWN'})
                saved = m.run_preparation({'date': '2026-11-27', 'slot': 'fri', 'feed_number': 1},
                    lambda: {'status': 'READY', 'episode': 'ep76'},
                    lambda ready: m.attempt_models(ready, attempt), lambda value: value)
                self.assertEqual(saved['status'], expected)
                last.write_text('actual result')
                self.assertIsNone(m.refusal.failed_before_upload(1, receipt, last, failure))
                self.assertEqual(len(saved['upload']['model_attempts']), 3 if expected == 'RETRYABLE' else 1)
                with tempfile.TemporaryDirectory() as tmp:
                    (Path(tmp)/'2026-11-27-fri-1.json').write_text(json.dumps(saved))
                    if expected == 'RETRYABLE':
                        self.assertEqual(m.first_feed(tmp, '2026-11-27'), (None, None))
                    else:
                        with self.assertRaisesRegex(ValueError, 'FIRST_FEED_UPLOAD_UNKNOWN'):
                            m.first_feed(tmp, '2026-11-27')


class ScheduledRetry(unittest.TestCase):
    wed = datetime.datetime(2026, 12, 16, 15, 35, tzinfo=m.TAIPEI)
    fri = wed + datetime.timedelta(days=2)
    ready = {'status': 'READY', 'episode': 'ep99'}
    done = {'status': 'DONE', 'episode': 'ep99'}
    timeout = {'status': 'RETRYABLE', 'reason': 'DRIVE_API_NOT_WRITTEN', 'transport': m.API_TRANSPORT,
               'api_exit_code': 2, 'pre_execution': True, 'external_mutations': 0,
               'write_state': 'NOT_WRITTEN', 'error': 'DRIVE_READ_FAILED'}

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        for target, name, options in [(m.time, 'sleep', {}), (m, 'preflight_upload', {'side_effect': lambda r: r})]:
            mock = patch.object(target, name, **options)
            setattr(self, name, mock.start())
            self.addCleanup(mock.stop)

    def test_timeout_before_write_then_done_in_same_slot(self):
        for index, now in enumerate((self.wed, self.fri, self.fri.replace(hour=18, minute=40))):
            state = self.root/str(index)
            writes = []
            def drive(ready):
                if not self.sleep.called:
                    return self.timeout
                writes.append(ready)
                return self.done
            self.sleep.reset_mock()
            result = m.execute_slot(now, state, lambda *a, **kw: self.ready, drive)
            self.assertEqual((result['status'], writes), ('DONE', [self.ready]))
            self.assertEqual(m.execute_slot(now, state, self.fail, self.fail)['status'], 'ALREADY_DONE')

    def test_no_upload_requires_positive_proof(self):
        for index, bad in enumerate(({'api_exit_code': 3}, {'write_state': 'UNKNOWN'}, {'external_mutations': 1})):
            result = m.execute_slot(self.wed, self.root/str(index), lambda *a: self.ready,
                                    lambda _: {**self.timeout, **bad})
            self.assertEqual(result['status'], 'STOPPED')
            self.sleep.assert_not_called()

    def test_prepare_and_preflight_share_one_budget(self):
        self.preflight_upload.side_effect = [ValueError('DRIVE_API_DRIVE_READ_FAILED'), self.ready]
        with patch.object(m, 'prepare_mainline', side_effect=[FileNotFoundError('source'), self.ready]) as prepare, \
                patch.object(m, 'upload_mainline', return_value=self.done):
            result = m.execute_mainline(self.fri.replace(hour=17, minute=20), self.root/'state', self.root/'runs')
            self.assertEqual((result['status'], prepare.call_count), ('DONE', 2))
        self.sleep.reset_mock()
        with patch.object(m, 'prepare_mainline', side_effect=[TimeoutError(), self.ready]) as prepare:
            result = m.execute_slot(self.wed, self.root/'state', prepare, lambda r: self.timeout)
        self.assertEqual((result['status'], result['stage'], self.sleep.call_count), ('STOPPED', 'upload', 2))
        self.assertLess(self.sleep.call_args_list[0].args[0], self.sleep.call_args_list[1].args[0])

    def test_large_plan_requires_time_before_first_or_repeated_writer(self):
        for phase in ('prepare', 'upload'):
            with self.subTest(phase=phase):
                root = self.root/phase
                root.mkdir()
                path = root/'manifest.json'
                path.write_text(json.dumps({'files': [{'file_name': f'note-{n}.md'} for n in range(144)]}))
                ready = dict(self.ready, manifest=str(path), manifest_sha256=m.sha256(path.read_bytes()))
                calls = []
                def prepare(*a, **kw):
                    if phase == 'prepare' and not self.sleep.called:
                        raise TimeoutError()
                    return ready
                def upload(packet):
                    calls.append(packet)
                    return self.timeout
                self.sleep.reset_mock()
                now = self.fri.replace(minute=56, second=40)  # 200 s until the first cutoff
                with patch.object(m.time, 'monotonic', return_value=0):
                    result = m.execute_slot(now, root, prepare, upload, source_route=m.formal_reader.MAC_LOCAL)
                self.assertEqual(len(calls), 0 if phase == 'prepare' else 1)
                self.assertEqual(result['status'], 'STOPPED')
                self.assertEqual(m.first_feed(root, '2026-12-18'), ('ep99', None))
                notice = m.failure_notice_plan('2026-12-18-fri-1', result)
                self.assertFalse(notice['feed_readback_required'])
                if phase == 'prepare':
                    self.assertEqual(notice['reason'], 'FEED_RETRY_DEADLINE')
                else:
                    self.assertTrue(m.api_not_written(result['upload']))
                history = json.loads((root/'inbox/feed-status.json').read_bytes())
                self.assertFalse(history['attempts'][-1]['unknown_write'])

    def test_deadline_and_oversleep(self):
        for index, now in enumerate((self.wed.replace(hour=16, minute=29, second=59),
                                     self.fri.replace(minute=59, second=59),
                                     self.fri.replace(hour=19, minute=34, second=59),
                                     self.fri.replace(hour=17, minute=19, second=59))):
            result = m.execute_slot(now, self.root/str(index), lambda *a, **kw: self.ready, lambda r: self.timeout)
            self.assertEqual(result['status'], 'STOPPED')
            self.sleep.assert_not_called()
        clock = [0]
        self.sleep.side_effect = lambda delay: clock.__setitem__(0, 600)
        with patch.object(m.time, 'monotonic', side_effect=lambda: clock[0]), \
                patch.object(m, 'prepare_mainline', return_value=self.ready), \
                patch.object(m, 'upload_mainline', return_value=self.timeout) as upload:
            result = m.execute_mainline(self.fri.replace(hour=17, minute=20), self.root/'state', self.root/'runs')
        self.assertEqual((result['status'], upload.call_count, self.sleep.call_count), ('STOPPED', 1, 1))

    def test_retry_readback_keeps_get_retries_after_deadline(self):
        api = m.api_module()
        clock = [0]
        body = b'{}'
        row = {'relative_path': 'note.json', 'mime': 'application/json', 'bytes': 2, 'sha256': m.sha256(body)}
        meta = {'id': 'fixture', 'name': 'note.json', 'parents': [m.INBOX_FOLDER],
                'mimeType': row['mime'], 'size': '2'}
        replies = [(503, {}, b'{}'), (200, {}, json.dumps(meta).encode()), (200, {}, body),
                   (200, {}, json.dumps({'files': [meta]}).encode())]
        calls = []
        def upload(ready):
            calls.append(ready)
            if len(calls) == 1:
                return self.timeout
            clock[0] = 4000  # the upload completed; only readback remains
            m.independent_readback({'files': [row]}, {'folders': [], 'files': [
                {'parent_id': m.INBOX_FOLDER, 'file_id': 'fixture'}]})
            return self.done
        with patch.object(api, 'load_credentials', return_value={}), patch.object(api, 'Auth'), \
                patch.object(api.Http, 'request', side_effect=replies) as get, \
                patch.object(m.time, 'monotonic', side_effect=lambda: clock[0]):
            result = m.execute_slot(self.wed, self.root, lambda *a: self.ready, upload)
        self.assertEqual((result['status'], len(calls), get.call_count), ('DONE', 2, 4), result.get('reason'))

    def test_no_write_is_durable_before_sleep_and_short_window_stops(self):
        path = self.root/'2026-12-18-fri-1.json'
        saved = []
        self.sleep.side_effect = lambda _: saved.append(json.loads(path.read_bytes())['status'])
        result = m.execute_slot(self.fri, self.root, lambda *a, **k: self.ready, lambda r: self.timeout)
        self.assertEqual(saved, ['RETRYABLE', 'RETRYABLE'])
        self.assertEqual(result['status'], 'STOPPED')
        self.sleep.reset_mock()
        now = self.fri.replace(minute=59, second=50)
        result = m.execute_slot(now, self.root/'short', lambda *a, **k: self.ready, lambda r: self.timeout)
        self.sleep.assert_not_called()
        self.assertTrue(m.api_not_written(result['upload']))

    def test_mainline_local_io_failure_does_not_publish_partial_directory(self):
        runs = self.root/'runs'
        target = runs/'2026-12-18-fri-mainline'
        snapshot = {'episode': 'ep99', 'files': []}
        write = m.write_new
        calls = []
        def once(path, raw):
            calls.append(path)
            if len(calls) == 1:
                raise TimeoutError('temporary IO')
            return write(path, raw)
        with patch.object(m.formal_reader, 'collect', return_value=snapshot), \
                patch.object(m, 'write_new', side_effect=once), patch.object(m, 'upload_mainline', return_value=self.done):
            result = m.execute_mainline(self.fri.replace(hour=17, minute=20), self.root/'state', runs)
        self.assertEqual(result['status'], 'DONE', result.get('reason'))
        plan = json.loads((target/'upload-manifest.json').read_bytes())
        self.assertEqual(Path(plan['files'][0]['local_path']), target/'START-HERE-EP99-mainline.md')
        self.assertTrue(Path(plan['files'][0]['local_path']).is_file())

    def test_mainline_stalled_get_has_time_to_return_not_written(self):
        # Simulate a hung root GET consuming the uploader's full per-request allowance.
        manifest = self.root/'plan.json'
        manifest.write_text('{"files":[]}')
        ready = dict(self.ready, manifest=str(manifest), manifest_sha256=m.sha256(manifest.read_bytes()))
        def stalled(command, **kw):
            def option(name, default):
                return int(command[command.index(name)+1]) if name in command else default
            reads = option('--read-retries', 3) + 1
            if reads * option('--timeout', 120) + reads * (reads - 1) >= kw['timeout']:
                raise subprocess.TimeoutExpired(command, kw['timeout'])
            Path(command[command.index('--receipt')+1]).write_text(json.dumps({'status': 'STOPPED',
                'write_state': 'NOT_WRITTEN', 'created': [], 'unknown_write': None, 'error': 'DRIVE_READ_FAILED'}))
            return subprocess.CompletedProcess(command, 2, '', '')
        with patch.object(m.subprocess, 'run', side_effect=stalled) as process, \
                patch.object(m, 'DRIVE_API_BASE', None), patch.object(m, 'prepare_mainline', return_value=ready):
            result = m.execute_mainline(self.fri.replace(hour=17, minute=20), self.root/'state', self.root/'runs')
        self.assertEqual((result['status'], process.call_count), ('STOPPED', 3), result.get('reason'))
        self.assertTrue(m.api_not_written(result['upload']))

    def test_collection_command_timeout_does_not_restart_the_collector(self):
        for case in ('mac', 'prior_gap', 'outer'):
            with self.subTest(case=case):
                self.sleep.reset_mock()
                reason = ('SOURCE_CHANGED_DURING_READ: ep99/cowork/brief.research.json'
                          if case == 'prior_gap' else 'PACKET_OR_COLLECTION_COMMAND_TIMEOUT')
                # wait-drive-session may retain an earlier source gap on a terminal timeout.
                pointer = dict(self.ready, status='STOPPED', reason=reason, failure_reason=reason,
                               late_first_allowed=False)
                calls = []
                def prepare(*args, **kwargs):
                    calls.append(1)
                    if case == 'outer':
                        raise subprocess.TimeoutExpired('wait-drive-session.py', 5700)
                    return dict(self.ready, status='STOPPED', reason=reason, pointer=pointer)
                result = m.execute_slot(self.fri, self.root/case, prepare, self.fail,
                                        source_route=m.formal_reader.MAC_LOCAL)
                self.assertEqual((result['status'], len(calls)), ('STOPPED', 1))
                self.assertIn('TimeoutExpired' if case == 'outer' else reason, result['reason'])
                self.sleep.assert_not_called()
                self.preflight_upload.assert_not_called()

    def test_read_only_preflight_timeout_retries_without_new_collection(self):
        self.preflight_upload.side_effect = [subprocess.TimeoutExpired('metadata', 30), self.ready]
        with patch.object(m, 'prepare_mainline', return_value=self.ready) as prepare:
            result = m.execute_slot(self.wed, self.root, prepare, lambda ready: self.done)
        self.assertEqual((result['status'], prepare.call_count, self.preflight_upload.call_count), ('DONE', 1, 2))
        self.sleep.assert_called_once_with(5)

    def test_mac_cutoff_preserves_filename_without_new_collection(self):
        reason = 'SOURCE_CHANGED_DURING_READ: ep99/cowork/brief.research.json'
        failure = dict(self.ready, status='STOPPED', reason='16:30 Taipei cutoff; ' + reason,
                       pointer={'failure_reason': reason, 'episode': 'ep99'})
        result = m.execute_slot(self.wed, self.root, lambda *a: failure, self.fail)
        self.sleep.assert_not_called()
        self.assertIn('brief.research.json', result.get('unsent_files', []))

    def test_usage_limit_then_unknown_never_sends_a_third_request(self):
        attempts = []
        def upload(ready):
            attempts.append(ready)
            if len(attempts) == 1:
                return {'status': 'RETRYABLE', 'reason': 'USAGE_LIMIT_BEFORE_UPLOAD',
                        'model_attempts': [{'status': 'CAPACITY', 'reason': 'USAGE_LIMIT',
                                            'pre_execution': True, 'external_mutations': 0}]}
            raise TimeoutError('lost response')
        result = m.execute_slot(self.fri, self.root, lambda *a, **kw: self.ready, upload)
        self.assertEqual((result['status'], len(attempts)), ('STOPPED', 2))
        self.assertNotIn('unsent_files', result)
        self.assertTrue(m.failure_notice_plan('2026-12-18-fri-1', result)['feed_readback_required'])
        self.assertEqual(m.execute_slot(self.fri, self.root, self.fail, self.fail)['status'], 'ALREADY_STOPPED')
        self.sleep.assert_called_once()

    def test_source_failure_names_file_and_keeps_episode_pinned(self):
        error = dict(self.ready, status='STOPPED', reason='SOURCE_REQUIRED_MISSING: ep99/research/note.md')
        result = m.execute_slot(self.fri, self.root, lambda *a, **kw: error, self.fail)
        self.assertEqual((result['status'], self.sleep.call_count), ('STOPPED', 2))
        self.assertIn('note.md', result['unsent_files'])
        self.assertNotIn('ep99/', str(result['unsent_files']))
        with patch.object(m, 'prepare_mainline', side_effect=[error, dict(self.ready, episode='ep100')]), \
                patch.object(m, 'upload_mainline', side_effect=self.fail):
            result = m.execute_mainline(self.fri.replace(hour=17, minute=20), self.root, self.root/'runs')
        self.assertIn('PINNED_EPISODE_CHANGED', result['reason'])

    def ordinary_feed(self):
        ready = CycleTest().method_fixture(self.root, [])
        path = Path(ready['manifest'])
        manifest = json.loads(path.read_bytes())
        manifest['files'][0].update(file_name='START-HERE.md', operation='update_or_create_unique', mime_type='text/markdown')
        packet = self.root/'session-packet.json'
        packet.write_bytes(b'{}')
        manifest['files'].append({'file_name': packet.name, 'folder_id': m.INBOX_FOLDER, 'file_id': m.PACKET_ID,
                                  'operation': 'update', 'publish_last': True, 'local_path': str(packet),
                                  'bytes': 2, 'sha256': m.sha256(b'{}'), 'mime_type': 'application/json'})
        path.write_text(json.dumps(manifest))
        ready.update(run=str(self.root), manifest_sha256=m.sha256(path.read_bytes()))
        return ready

    def test_ordinary_feed_stalled_retry_get_leaves_receipt_before_cutoff(self):
        ready = self.ordinary_feed()
        clock = [0]
        self.sleep.side_effect = lambda delay: clock.__setitem__(0, clock[0] + delay)
        calls = []
        def stalled(command, **kw):
            def option(name, default):
                return int(command[command.index(name)+1]) if name in command else default
            reads = option('--read-retries', 3) + 1
            seconds = option('--timeout', 120)
            calls.append((reads, seconds, kw['timeout']))
            # First GET fails fast. Then exhaust every GET with the uploader's
            # linear backoff, just as a stalled root listing would.
            elapsed = 15 if len(calls) == 1 else reads * seconds + reads * (reads - 1)
            clock[0] += min(elapsed, kw['timeout'])
            if elapsed >= kw['timeout']:
                raise subprocess.TimeoutExpired(command, kw['timeout'])
            Path(command[command.index('--receipt')+1]).write_text(json.dumps({'status': 'STOPPED',
                'write_state': 'NOT_WRITTEN', 'created': [], 'unknown_write': None, 'error': 'DRIVE_READ_FAILED'}))
            return subprocess.CompletedProcess(command, 2, '', '')
        now = self.fri.replace(minute=56, second=40)  # 200 seconds until 16:00
        state = self.root/'state'
        with patch.object(m.time, 'monotonic', side_effect=lambda: clock[0]), \
                patch.object(m.subprocess, 'run', side_effect=stalled), patch.object(m, 'DRIVE_API_BASE', None):
            result = m.execute_slot(now, state, lambda *a, **kw: ready, m.api_upload,
                                    source_route=m.formal_reader.MAC_LOCAL)
        self.assertEqual(result['status'], 'STOPPED')
        self.assertEqual(len(calls), 2, calls)
        self.assertEqual(calls[0], (4, 120, 5400))
        self.assertEqual(calls[1][2], 180)
        self.assertTrue(m.api_not_written(result['upload']), result['upload'].get('reason'))
        reads, seconds, remaining = calls[1]
        self.assertGreaterEqual(reads, 2)  # allow a 401 refresh
        self.assertGreater(seconds, 0)
        self.assertLessEqual((reads + 2) * seconds + reads * (reads - 1) + 10, remaining)
        self.assertLess(clock[0], 200)
        self.assertEqual(m.first_feed(state, '2026-12-18'), (ready['episode'], None))

    def test_api_exit_two_reuses_final_bytes_with_new_receipts(self):
        ready = self.ordinary_feed()
        plans = []
        def before_write(plan, receipt, log):
            plans.append(json.loads(plan.read_bytes())['files'])
            m.write_new(receipt, json.dumps({'status': 'STOPPED', 'write_state': 'NOT_WRITTEN', 'created': [],
                'unknown_write': None, 'error': 'TOKEN_REFRESH_REJECTED', 'error_detail': 'HTTP 503 UNAVAILABLE'}).encode())
            return 2
        with patch.object(m, 'run_api_uploader', side_effect=before_write):
            result = m.execute_slot(self.fri, self.root/'state', lambda *a, **kw: ready, m.api_upload)
        self.assertEqual((result['status'], len(plans)), ('STOPPED', 3), result.get('reason'))
        self.assertEqual(plans, [plans[0]] * 3)
        self.assertEqual(len(list(self.root.glob('drive-api-*/upload-receipt.json'))), 3)
        self.assertEqual(result['unsent_files'], ['START-HERE.md', 'feed-status.json', 'session-packet.json'])
        self.assertEqual(m.first_feed(self.root/'state', '2026-12-18'), (None, None))

    def test_three_failures_one_real_sender_notification_with_frozen_names(self):
        config = self.root/'data/production-notify/telegram-channel.json'
        config.parent.mkdir(parents=True)
        config.write_text(json.dumps({'enabled': True, 'env_file': str(self.root/'unused')}))
        source = self.root/'manifest.json'
        files = [{'file_name': name, 'folder_id': 'private-folder-id'} for name in ('筆記.md', 'session-packet.json')]
        source.write_text(json.dumps({'files': files}))
        ready = dict(self.ready, manifest=str(source), manifest_sha256=m.sha256(source.read_bytes()))
        state = self.root/'state'
        def runner(command, **kw):
            self.assertIn('sendOpsAlert({', command[3])
            command[3] = 'import fs from "node:fs";' + command[3].replace('sendOpsAlert({',
                'sendOpsAlert({env:{},transport:async msg=>{fs.appendFileSync(process.argv[1]+"/sent",'
                'JSON.stringify(msg)+"\\n");return {outcome:"sent"}},')
            return subprocess.run(command, **kw)
        with patch.object(m, 'api_upload', return_value=self.timeout) as drive:
            result = m.execute_slot(self.wed, state, lambda *a: ready, drive)
        self.assertEqual((result['status'], drive.call_count), ('STOPPED', 3))
        self.assertEqual(len({c.args[0]['manifest_sha256'] for c in drive.call_args_list}), 1)
        for expected, stopped in [('notified', result), ('deduped', m.execute_slot(self.wed, state, self.fail, self.fail))]:
            alert = m.alert_friday_stop(stopped, coordination=self.root/'coord', notification_root=self.root, runner=runner)
            self.assertEqual(alert['notification']['action'], expected)
            Path(result['preparation']['manifest']).write_text('{}')
        message, = (self.root/'sent').read_text().splitlines()
        print(message)
        for part in ('週三放料 STOPPED', 'ep99', '15:35', '筆記.md', 'feed-status.json', 'session-packet.json'):
            self.assertIn(part, message)
        self.assertNotIn('private-folder-id', message)


class StopAlert(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.coord = self.root/'coordination.md'
        self.stop = {'date': '2026-12-16', 'slot': 'wed', 'status': 'STOPPED', 'stage': 'method_preflight',
                     'reason': 'ValueError: DRIVE_API_TOKEN_REFRESH_REJECTED', 'preparation': {'episode': 'ep81'}}

    def mainline_run(self, minute=20, second=0):
        now = datetime.datetime(2026, 12, 4, 17, minute, second, tzinfo=m.TAIPEI)
        state, runs = self.root/'state', self.root/'runs'
        runs.mkdir(exist_ok=True)
        with patch.object(m.formal_reader, 'source_context', return_value=({}, self.root)), \
                patch.object(m.formal_reader, 'open_original', side_effect=lambda root, path, mac: path.open('rb')):
            return m.execute_mainline(now, state, runs)

    def test_jp67_busy_stop_and_once_per_incident(self):
        state = self.root/'state'
        state.mkdir()
        (self.root/'episode-registry.json').write_text(json.dumps({'active_episode': 'ep78', 'episodes': {
            'ep78': {'episode': 78, 'air_date': '2026-12-04', 'slot_type': 'fri', 'status': 'in_production'}}}))
        config = self.root/'data/production-notify/telegram-channel.json'
        config.parent.mkdir(parents=True)
        config.write_text(json.dumps({'enabled': True, 'env_file': str(self.root/'unused')}))
        (self.root/'.local/state/jcv-podcast/drive-feed/logs').mkdir(parents=True)
        sent = self.root/'sent'
        run = subprocess.run
        def fake(command, **kw):
            if 'sendOpsAlert' in command[3]:
                self.assertEqual(command[-2], str(self.root))
                command[3] = 'import fs from "node:fs";' + command[3].replace('sendOpsAlert({',
                    'sendOpsAlert({env:{},transport:async msg=>{fs.appendFileSync(process.argv[1]+"/sent",'
                    'JSON.stringify(msg)+"\\n");return {outcome:"sent"}},')
            return run(command, **kw)
        with patch.object(m.platform, 'system', return_value='Darwin'), patch.object(Path, 'home', return_value=self.root), \
                patch.object(m.formal_reader, 'MAC_FORMAL_ROOT', self.root), patch.object(m.subprocess, 'run', fake), \
                patch.object(m.time, 'sleep') as sleep, m.writer_lock(state, 'other'):
            for count in (1, 2):
                result = self.mainline_run()
                m.record_stop_alert(result, self.root/'runs')
                receipts = [json.loads(p.read_text()) for p in (self.root/'runs').glob('*.alert.json')]
                self.assertEqual((result['status'], len(receipts), sent.exists()), ('STOPPED', count, True))
                self.assertEqual(sleep.call_count, 6)
                self.assertTrue(all(call.args == (10,) for call in sleep.call_args_list))
                sleep.reset_mock()
                self.assertTrue(all(r['status'] == 'STOPPED' and r['reason'] == 'DRIVE_WRITER_BUSY' for r in receipts))
                self.assertFalse((state/'2026-12-04-fri-mainline.json').exists())
            self.assertEqual(sorted(r['notification']['action'] for r in receipts), ['deduped', 'notified'])
            self.assertEqual([json.loads(line) for line in sent.read_text().splitlines()], [
                {'title': '週五放料 STOPPED', 'body': '2026-12-04 ep78 本週研究主線名單沒送到寫稿端，原因是鎖忙。請 t11 處理。'}])

    def test_jp67_short_busy_releases_before_upload(self):
        state = self.root/'state'
        state.mkdir()
        key = '2026-12-04-fri-mainline'
        with (state/(key+'.lock')).open('a+b') as lock:
            m.fcntl.flock(lock, m.fcntl.LOCK_EX)
            with patch.object(m.time, 'sleep', side_effect=lambda _: m.fcntl.flock(lock, m.fcntl.LOCK_UN)) as sleep, \
                    patch.object(m, 'prepare_mainline', return_value={'status': 'READY', 'episode': 'ep78'}) as prepare, \
                    patch.object(m, 'upload_mainline', return_value={'status': 'DONE', 'episode': 'ep78'}) as upload:
                result = self.mainline_run()
                self.assertEqual(result['status'], 'DONE')
                sleep.assert_called_once_with(10)
                prepare.assert_called_once()
                upload.assert_called_once()
                self.assertIsNone(m.alert_friday_stop(result, runner=self.fail))
                with m.writer_lock(state, 'other'):
                    self.assertEqual(self.mainline_run()['status'], 'ALREADY_DONE')
                self.assertEqual(sleep.call_count, 1)

    def test_jp67_deadline_never_sleeps_into_next_window(self):
        state = self.root/'state'
        state.mkdir()
        with m.writer_lock(state, 'other'), patch.object(m.time, 'sleep', side_effect=self.fail):
            self.assertEqual(self.mainline_run(29, 55)['status'], 'STOPPED')

    def test_both_slots_use_existing_sender_key_and_lock_on_repeat(self):
        # Run the real JS deduper against an isolated flag, with a fake transport only.
        config = self.root/'data/production-notify/telegram-channel.json'
        config.parent.mkdir(parents=True)
        config.write_text(json.dumps({'enabled': True, 'env_file': str(self.root/'unused')}))
        def runner(command, **kw):
            self.assertEqual(command[-2], str(self.root))
            self.assertIn('sendOpsAlert({', command[3])
            command[3] = command[3].replace('sendOpsAlert({',
                'sendOpsAlert({env:{},transport:async()=>({outcome:"sent"}),')
            return subprocess.run(command, **kw)
        for state in (self.stop, dict(self.stop, date='2026-12-18', slot='fri', feed_number=1)):
            first = m.alert_friday_stop(state, coordination=self.coord, notification_root=self.root, runner=runner)
            again = m.alert_friday_stop(dict(state, status='ALREADY_STOPPED', previous=state),
                                        coordination=self.coord, notification_root=self.root, runner=runner)
            self.assertEqual((first['notification']['action'], again['notification']['action']), ('notified', 'deduped'))
            self.assertEqual(first['notification']['key'], again['notification']['key'])
        self.assertEqual(len((config.parent/'log.jsonl').read_text().splitlines()), 2)
        for status in ('DONE', 'READY', 'ALREADY_DONE'):
            self.assertIsNone(m.alert_friday_stop(dict(self.stop, status=status), coordination=self.coord, runner=self.fail))
        # Friday feed 1 RETRYABLE stays silent (18:40 will retry).
        fri1_retry = dict(self.stop, date='2026-12-18', slot='fri', feed_number=1, status='RETRYABLE')
        self.assertIsNone(m.alert_friday_stop(fri1_retry, coordination=self.coord, runner=self.fail))
        # Wednesday pack 1 RETRYABLE fires once with RETRYABLE title, repeat dedupes.
        wed_retry = dict(self.stop, status='RETRYABLE')
        first_r = m.alert_friday_stop(wed_retry, coordination=self.coord, notification_root=self.root, runner=runner)
        again_r = m.alert_friday_stop(wed_retry, coordination=self.coord, notification_root=self.root, runner=runner)
        self.assertEqual((first_r['notification']['action'], again_r['notification']['action']), ('notified', 'deduped'))
        self.assertIn('RETRYABLE', (config.parent/'log.jsonl').read_text().splitlines()[-1])

    def test_mac_requires_physical_root_with_exact_mode(self):
        good = self.root/'podcast'
        good.mkdir(mode=0o700)
        link = self.root/'link'
        link.symlink_to(good)
        (good/'child').mkdir(mode=0o755)
        unsafe = self.root/'unsafe'
        unsafe.mkdir()
        unsafe.chmod(0o750)
        with patch.object(m.platform, 'system', return_value='Darwin'):
            for target in (link, link/'child', self.root/'missing', unsafe, self.coord):
                for status in ('STOPPED', 'ALREADY_STOPPED'):
                    state = dict(self.stop, status=status)
                    alert = m.alert_friday_stop(state, coordination=self.coord, notification_root=target,
                                                runner=lambda *a, **kw: self.fail('unsafe root'))
                    self.assertEqual(alert['notification'], {'action': 'root_unavailable'})
                    self.assertEqual(state['status'], status)
            for mode in (0o700, 0o755):
                good.chmod(mode)
                with patch.object(m.formal_reader, 'MAC_FORMAL_ROOT', good), patch.object(m.subprocess, 'run') as run:
                    run.return_value.stdout = '{"action":"no_channel"}'
                    self.assertEqual(m.alert_friday_stop(self.stop, coordination=self.coord)['notification']['action'], 'no_channel')
                    self.assertEqual(run.call_args.args[0][-2], str(good))

    def test_linux_paths_and_allowlisted_alert_only(self):
        coord = self.root/'app/test/.tmp/session-coordination.md'
        coord.parent.mkdir(parents=True)
        fake_id = '1' + 'Ab_09-' * 6
        secret = 'fake-secret-value'
        state = dict(self.stop, reason=self.stop['reason'] + ': token=' + secret + ' /private/' + fake_id,
                     google_reason=fake_id)
        with patch.object(m.platform, 'system', return_value='Linux'), patch.object(Path, 'home', return_value=self.root), \
                patch.object(m.subprocess, 'run') as run:
            run.return_value.stdout = '{"action":"disabled"}'
            m.alert_friday_stop(state)
            command = run.call_args.args[0]
            self.assertEqual(command[-2], str(self.root/'app/jcv-podcast/podcast'))
            self.assertEqual(command[-1], 'ep81 2026-12-16-wed reason=DRIVE_API_TOKEN_REFRESH_REJECTED')
            bad = dict(state, preparation={'episode': fake_id}, reason='Bearer ' + secret, google_reason='token=' + secret)
            m.alert_friday_stop(bad)
            self.assertEqual(run.call_args.args[0][-1], 'unknown 2026-12-16-wed reason=METHOD_PREFLIGHT_STOPPED')
            for leak in (secret, fake_id, '/private/'):
                self.assertNotIn(leak, coord.read_text() + str(run.call_args_list))

    def test_mac_preflight_google_stop_stdout_and_run_receipt(self):
        class Clock(datetime.datetime):
            @classmethod
            def now(cls, tz=None):
                return cls(2026, 12, 16, 7, 35, tzinfo=datetime.timezone.utc).astimezone(tz)
        reader = m.ApiReader.__new__(m.ApiReader)
        def rejected():
            raise m.api_module().Stop('TOKEN_REFRESH_REJECTED', 'HTTP 400 invalid_grant')
        state, runs = self.root/'state', self.root/'runs'
        ready = CycleTest().method_fixture(self.root, ['editorial-method.md'])
        ready['episode'] = 'ep81'
        manifest = Path(ready['manifest'])
        manifest.write_text(json.dumps({**json.loads(manifest.read_bytes()), 'episode': ready['episode']}))
        ready['manifest_sha256'] = hashlib.sha256(manifest.read_bytes()).hexdigest()
        def runner(command, **kwargs):
            if command[1].endswith('wait-drive-session.py'):
                return subprocess.CompletedProcess(command, 0, json.dumps(ready), '')
            self.assertIn('sendOpsAlert', command[3])
            self.assertEqual(command[-2], str(self.root))
            self.assertEqual(command[-1], 'ep81 2026-12-16-wed reason=DRIVE_API_TOKEN_REFRESH_REJECTED google=invalid_grant')
            return subprocess.CompletedProcess(command, 0, json.dumps({'action': action}), '')
        with patch.object(m.datetime, 'datetime', Clock), patch.object(m.platform, 'system', return_value='Darwin'), \
                patch.object(m.formal_reader, 'MAC_FORMAL_ROOT', self.root), patch.object(m, 'require_development_host'), \
                patch.object(m.subprocess, 'run', side_effect=runner), \
                patch.object(m, 'feed_reader', side_effect=lambda: reader.call(rejected)), \
                patch.object(m, 'publish_failure_notice', return_value={'status': 'FAILURE_NOTICE_NOT_WRITTEN'}):
            for i, action in enumerate(('sent', 'no_channel', 'config_invalid', 'disabled', 'root_unavailable')):
                if action == 'root_unavailable':
                    m.formal_reader.MAC_FORMAL_ROOT = self.root/'missing'
                output = io.StringIO()
                prior = set(runs.glob('*.alert.json'))
                with contextlib.redirect_stdout(output):
                    self.assertEqual(m.main(['--state-root', str(state), '--run-root', str(runs)]), 3)
                result = json.loads(output.getvalue())
                receipt, = set(runs.glob('*.alert.json')) - prior
                for record in (result, json.loads(receipt.read_bytes())):
                    self.assertEqual(record['status'], 'ALREADY_STOPPED' if i else 'STOPPED')
                    self.assertEqual(record['notification'], {'action': action})
                intent = (state/'2026-12-16-wed.json').read_bytes()
                if not i:
                    original = intent
                    self.assertEqual(json.loads(intent)['google_reason'], 'invalid_grant')
                self.assertEqual(intent, original)


class FailureNotice(unittest.TestCase):
    key = '2026-12-04-fri-1'
    first = datetime.datetime(2026, 12, 4, 15, 35, tzinfo=m.TAIPEI)
    late = datetime.datetime(2026, 12, 4, 18, 40, tzinfo=m.TAIPEI)

    def stopped(self, episode='ep78', retry=False):
        reason = 'LOCAL_SOURCE_IO_EAGAIN' if retry else 'SOURCE_REFERENCE_BINDING_MISMATCH: ep78/source.json'
        return {'status': 'STOPPED', 'episode': episode, 'reason': reason, 'pointer': {
            'episode': episode, 'failure_reason': reason, 'late_first_allowed': retry}}

    def test_mac_natural_controller_calls_local_reader_and_failure_notice(self):
        class Clock(datetime.datetime):
            @classmethod
            def now(cls, tz=None):
                return cls(2026, 12, 4, 7, 35, tzinfo=datetime.timezone.utc).astimezone(tz)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            workspace = root/'workspace'
            (workspace/'scripts/lib').mkdir(parents=True)
            for f in ('scripts/launch-codex.sh', 'scripts/lib/provider-identity-from-output.mjs'):
                (workspace/f).write_text('never run this fixture dependency')
            pointer = {**self.stopped(), 'failure_reason': 'FORMAL_MAC_ROOT_MISSING', 'late_first_allowed': False}
            def run(command, **_):
                self.assertTrue(command[1].endswith('/wait-drive-session.py'))
                self.assertIn('--mac-local', command)
                self.assertNotIn('--bridge-exec', command)
                self.assertEqual(command[command.index('--air-date')+1], '2026-12-04')
                self.assertEqual(command[command.index('--feed-number')+1], '1')
                return subprocess.CompletedProcess(command, 3, json.dumps(pointer), '')
            with patch.object(m.datetime, 'datetime', Clock), \
                    patch.object(m.platform, 'system', return_value='Darwin'), \
                    patch.object(m, 'require_development_host'), \
                    patch.object(m.roots, 'resolve_workspace_root', return_value=workspace), \
                    patch.object(m, 'publish_failure_notice', return_value=None) as notice, \
                    patch.object(m, 'alert_friday_stop', return_value=None), patch.object(m.subprocess, 'run', side_effect=run):
                with contextlib.redirect_stdout(io.StringIO()):
                    self.assertEqual(m.main(['--state-root', str(root/'state'), '--run-root', str(root/'runs')]), 3)
            notice.assert_called_once_with(root/'state', self.key)
            state = json.loads((root/'state'/f'{self.key}.json').read_bytes())
            self.assertEqual((state['status'], state['source_route'], state['preparation']['episode']),
                             ('STOPPED', 'mac-local/v1', 'ep78'))

    def test_permanent_mac_source_stop_blocks_1840_but_a_proved_transient_stays_same_episode(self):
        for retry in (False, True):
            with self.subTest(retry=retry), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                m.execute_slot(self.first, root, lambda *a, **k: self.stopped(retry=retry), self.fail,
                               source_route=m.formal_reader.MAC_LOCAL)
                calls = []
                result = m.execute_slot(self.late, root, lambda *a, **k: calls.append(k) or self.stopped(), self.fail,
                                        source_route=m.formal_reader.MAC_LOCAL)
                if retry:
                    self.assertEqual(calls, [{'feed_number': 1, 'attempt_key': '2026-12-04-fri-2-first',
                                              'expected_episode': 'ep78'}])
                    self.assertEqual(result['feed_number'], 1)
                else:
                    self.assertEqual(calls, [])
                    self.assertIn('FIRST_FEED_PREPARE_REQUIRES_READBACK', result['reason'])

    def test_failure_notice_only_creates_once_and_recovers_unknown_notice_via_readback(self):
        for result_after_write in (False, True):
            with self.subTest(result_after_write=result_after_write), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                stopped = m.execute_slot(self.first, root, lambda *a, **k: self.stopped(), self.fail,
                                         source_route=m.formal_reader.MAC_LOCAL)
                self.assertEqual(stopped['status'], 'STOPPED')
                key, calls, visible = self.key, [], {}
                test = self
                class FixtureReader:
                    def listing(self, folder):
                        test.assertEqual(folder, m.INBOX_FOLDER)
                        return {'completeness': 'below_top_k_no_flags', 'files': list(visible.values())}
                    def metadata(self, ident):
                        return visible[ident]
                    def raw(self, meta):
                        return meta['raw']
                    def close(self): pass
                def fake_upload_run(command, **kwargs):
                    test.assertEqual(command[2], str(m.UPLOADER))
                    test.assertIn('upload', command)
                    manifest_path = Path(command[command.index('--manifest') + 1])
                    receipt_path = Path(command[command.index('--receipt') + 1])
                    manifest = json.loads(manifest_path.read_bytes())
                    test.assertEqual(manifest['allowed_root'], m.INBOX_FOLDER)
                    test.assertEqual(len(manifest['files']), 1)
                    row = manifest['files'][0]
                    test.assertEqual(row['relative_path'], 'FEED-FAILURE-EP78-2026-12-04-fri-1.json')
                    test.assertEqual(row['mime'], 'application/json')
                    test.assertEqual(row['operation'], 'create_or_reuse_exact')
                    claim = root / 'failure-notices' / key / 'dispatch.json'
                    test.assertEqual(json.loads(claim.read_bytes())['status'], 'REQUESTED_UNCONFIRMED')
                    raw = Path(row['local_path']).read_bytes()
                    calls.append(raw)
                    if result_after_write:
                        visible['fixture-id'] = {'id': 'fixture-id', 'title': row['relative_path'], 'raw': raw,
                                                 'parent_ids': [m.INBOX_FOLDER], 'mime_type': 'application/json'}
                    receipt_path.write_text(json.dumps({
                        'status': 'STOPPED', 'write_state': 'UNKNOWN', 'error': 'UPLOAD_RESULT_UNKNOWN',
                        'files': [], 'created': [], 'unknown_write': {'kind': 'file'}}))
                    return subprocess.CompletedProcess(command, 3, '', 'provider payload should not be recorded')
                original_state = (root/(key+'.json')).read_bytes()
                with patch.object(m.subprocess, 'run', side_effect=fake_upload_run):
                    first = m.publish_failure_notice(root, key, reader=FixtureReader)
                    second = m.publish_failure_notice(root, key, reader=FixtureReader)
                    third = m.publish_failure_notice(root, key, reader=FixtureReader)
                self.assertEqual(first['status'], 'FAILURE_NOTICE_UNKNOWN_DO_NOT_RESEND')
                self.assertEqual(second['status'], 'FAILURE_NOTICE_CONFIRMED' if result_after_write else first['status'])
                self.assertEqual(third['status'], 'FAILURE_NOTICE_ALREADY_CONFIRMED' if result_after_write else first['status'])
                self.assertEqual(len(calls), 1)
                msg = json.loads(calls[0])
                self.assertEqual((msg['episode'], msg['scheduled_taipei'], msg['feed_write_outcome']),
                                 ('ep78', '15:35', 'NOT_STARTED'))
                self.assertIn('SOURCE_REFERENCE_BINDING_MISMATCH', msg['reason'])
                self.assertNotIn(b'provider payload', calls[0])
                self.assertNotIn('provider payload', json.dumps(first))
                self.assertEqual((root/(key+'.json')).read_bytes(), original_state)

    def test_unknown_feed_never_reuploads_and_notice_remains_an_explicit_readback_request(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            ready = {'status': 'READY', 'episode': 'ep78'}
            called = []
            def upload(_):
                called.append('upload')
                saved = json.loads((root/(self.key+'.json')).read_bytes())
                self.assertEqual(saved['status'], 'UPLOAD_INTENT_UNKNOWN')
                raise TimeoutError('provider timeout')
            with patch.object(m, 'preflight_upload', return_value=ready):
                state = m.execute_slot(self.first, root, lambda *a, **k: ready, upload, source_route=m.formal_reader.MAC_LOCAL)
                again = m.execute_slot(self.first, root, self.fail, self.fail)
                later = m.execute_slot(self.late, root, self.fail, self.fail)
            self.assertEqual(called, ['upload'])
            self.assertEqual((state['status'], again['status'], later['status']), ('STOPPED', 'ALREADY_STOPPED', 'STOPPED'))
            self.assertIn('FIRST_FEED_UPLOAD_UNKNOWN_REQUIRES_READBACK', later['reason'])
            planned = m.failure_notice_plan(self.key, state)
            self.assertEqual((planned['episode'], planned['feed_write_outcome'], planned['feed_readback_required']),
                             ('ep78', 'UNKNOWN', True))

    def test_unverified_episode_is_local_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            m.execute_slot(self.first, root, lambda *a, **k: self.stopped(episode=None), self.fail,
                           source_route=m.formal_reader.MAC_LOCAL)
            receipt = m.publish_failure_notice(root, self.key, reader=self.fail)
            self.assertEqual(receipt['status'], 'FAILURE_NOTICE_LOCAL_ONLY_EPISODE_UNVERIFIED')
            plan = json.loads((root/'failure-notices'/self.key/'plan.json').read_bytes())
            self.assertEqual((plan['key'], plan['episode'], plan['reason']), (self.key, None, self.stopped()['reason']))


class RootMetadataEvents(unittest.TestCase):
    def setUp(self):
        helper_spec = importlib.util.spec_from_file_location('root_metadata_fixture',
            Path(__file__).with_name('drive-agent-route.test.py'))
        self.helper = importlib.util.module_from_spec(helper_spec)
        helper_spec.loader.exec_module(self.helper)
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.ready, self.receipt, self.trace = self.helper.external_replay(Path(self.temp.name))
        fixture = json.loads((Path(__file__).parent / 'fixtures/jp19-root-metadata.json').read_text())
        self.roots = [{k: v for k, v in event.items() if k != 'source_event_index'}
                      for event in fixture['events']]

    def verify(self, events):
        trace = {**self.trace, 'events': events + self.trace['events']}
        self.helper.change_trace(self.receipt, trace)
        return m.verify_upload_receipt(self.ready, self.receipt)

    def test_jp19_root_metadata_before_file_events_passes(self):
        self.assertEqual(self.verify(self.roots)['status'], 'DONE')

    def test_known_method_root_absent_from_run_is_not_allowed(self):
        final = json.loads(Path(self.receipt['final_manifest_path']).read_bytes())
        final['method_candidates'] = []
        receipt = {**self.receipt, 'verified_methods': []}
        trace = {**self.trace, 'events': [self.roots[1]] + self.trace['events']}
        self.helper.change_trace(receipt, trace)
        with self.assertRaisesRegex(ValueError, 'EVENT_METADATA_OUTSIDE_SCOPE'):
            m.verify_upload_events(self.ready, receipt, final)

    def test_unknown_and_denied_folder_metadata_still_rejected(self):
        for ident in ('unknown-folder', *m.DENIED_FOLDERS):
            with self.subTest(ident=ident):
                event = json.loads(json.dumps(self.roots[0]))
                event['arguments']['fileId'] = event['result']['structuredContent']['id'] = ident
                with self.assertRaisesRegex(ValueError, 'EVENT_METADATA_OUTSIDE_SCOPE'):
                    self.verify([event])

    def test_root_metadata_requires_matching_id_folder_mime_and_read_only_arguments(self):
        for change, error in ((lambda e: e['result']['structuredContent'].update(id='wrong-id'),
                               'EVENT_METADATA_ID_MISMATCH'),
                              (lambda e: e['result']['structuredContent'].update(mime_type='text/plain'),
                               'EVENT_ROOT_FOLDER_METADATA_MISMATCH'),
                              (lambda e: e['arguments'].update(addParents='outside-folder'),
                               'EVENT_ROOT_FOLDER_METADATA_MISMATCH'),
                              (lambda e: e['result'].update(isError=True),
                               'EVENT_METADATA_ID_MISMATCH')):
            with self.subTest(error=error):
                event = json.loads(json.dumps(self.roots[0])); change(event)
                with self.assertRaisesRegex(ValueError, error):
                    self.verify([event])

    def test_root_and_outside_ids_cannot_be_updated(self):
        for ident in [e['arguments']['fileId'] for e in self.roots] + ['outside-file']:
            with self.subTest(ident=ident):
                event = {'tool': 'google_drive.update_file', 'arguments': {'fileId': ident},
                         'result': {'structuredContent': {}}}
                with self.assertRaisesRegex(ValueError, 'EVENT_MUTATION_OUTSIDE_SCOPE_OR_REPEATED'):
                    self.verify(self.roots + [event])

    def test_unplanned_uploads_to_roots_and_outside_folders_still_rejected(self):
        for parent in [e['arguments']['fileId'] for e in self.roots] + ['outside-folder']:
            with self.subTest(parent=parent):
                event = {'tool': 'google_drive.upload_file',
                         'arguments': {'file_name': 'unplanned.txt', 'parent_folder_id': parent},
                         'result': {'structuredContent': {'id': 'unplanned-file'}}}
                with self.assertRaisesRegex(ValueError, 'EVENT_UPLOAD_ID_MISMATCH'):
                    self.verify(self.roots + [event])


class UploadCompatibilityEvents(unittest.TestCase):
    def setUp(self):
        helper_spec = importlib.util.spec_from_file_location('compat_replay',
            Path(__file__).with_name('drive-agent-route.test.py'))
        self.helper = importlib.util.module_from_spec(helper_spec)
        helper_spec.loader.exec_module(self.helper)
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.ready, self.receipt, self.trace = self.helper.external_replay(Path(self.temp.name))
        self.shapes = json.loads((Path(__file__).parent / 'fixtures/jp22-event-shapes.json').read_text())['events']

    def verify(self):
        self.helper.change_trace(self.receipt, self.trace)
        return m.verify_upload_receipt(self.ready, self.receipt)

    def early_readback(self):
        import copy
        final = json.loads(Path(self.receipt['final_manifest_path']).read_bytes())
        row = final['files'][0]
        ident = self.receipt['verified_files'][0]['drive_id']
        events = self.trace['events']
        before = events[0]
        after = copy.deepcopy(before)
        before['result']['structuredContent']['files'] = [
            r for r in before['result']['structuredContent']['files'] if r['id'] != ident]
        upload = {'tool': 'google_drive.upload_file', 'arguments': {
            'file_uri': row['local_path'], 'file_name': row['file_name'],
            'parent_folder_id': row['folder_id'], 'mime_type': row['mime_type']},
            'result': {'structuredContent': {'id': ident}}}
        at = next(i for i, e in enumerate(events) if e['tool'] == 'google_drive.get_file_metadata'
                  and e['arguments']['fileId'] == ident)
        events.insert(at, upload)
        events.insert(at + 3, after)  # upload → metadata → raw → complete listing, like JP-19 43–46.
        self.receipt['external_mutations'] += 1
        self.assertEqual([e['tool'] for e in events[at:at + 4]],
                         [e['tool'] for e in self.shapes if 43 <= e['source_event_index'] <= 46])
        return upload, events[at + 1], events[at + 2], after

    def expansion(self, count=None):
        import copy
        first = self.trace['events'][0]
        original = first['result']['structuredContent']['files']
        count = count or self.shapes[1]['row_count']
        rows = original + [{'id': 'extra-' + str(i), 'title': 'unused-' + str(i)}
                           for i in range(count - len(original))]
        first['result']['structuredContent'] = {'files': rows[:100]}
        second = copy.deepcopy(first)
        second['arguments']['top_k'] = self.shapes[1]['top_k']
        second['result']['structuredContent'] = {'files': rows}
        self.trace['events'].insert(1, second)
        return second

    def test_jp19_full_100_then_complete_157_of_200(self):
        self.expansion()
        self.assertEqual(self.verify()['status'], 'DONE')

    def test_expansion_still_full_or_flagged_is_rejected(self):
        second = self.expansion(200)
        with self.assertRaisesRegex(ValueError, 'EVENT_LIST_INCOMPLETE'):
            self.verify()
        second['result']['structuredContent']['files'].pop()
        second['result']['structuredContent']['truncated'] = True
        with self.assertRaisesRegex(ValueError, 'EVENT_LIST_INCOMPLETE'):
            self.verify()

    def test_jp19_upload_metadata_raw_then_listing_passes(self):
        self.early_readback()
        self.assertEqual(self.verify()['status'], 'DONE')

    def test_early_readback_requires_later_unique_id_evidence(self):
        _, _, _, after = self.early_readback()
        self.trace['events'].remove(after)
        with self.assertRaises(ValueError):
            self.verify()

    def test_early_readback_wrong_id_and_duplicate_name_rejected(self):
        import copy
        _, _, raw, after = self.early_readback()
        original = copy.deepcopy(self.trace)
        raw['arguments']['url'] = 'https://drive.google.com/file/d/foreign/view'
        with self.assertRaisesRegex(ValueError, 'EVENT_RAW_READBACK_MISSING'):
            self.verify()
        self.trace = copy.deepcopy(original)
        after = next(e for e in self.trace['events'][2:] if e['tool'] == 'google_drive.list_folder'
                     and e['arguments']['url'].endswith(m.INBOX_FOLDER))
        ident = self.receipt['verified_files'][0]['drive_id']
        row = next(r for r in after['result']['structuredContent']['files'] if r['id'] == ident)
        after['result']['structuredContent']['files'].append({**row, 'id': 'same-name-foreign'})
        with self.assertRaisesRegex(ValueError, 'MISSING_OR_DUPLICATE_NAME'):
            self.verify()
        self.trace = copy.deepcopy(original)
        after = next(e for e in self.trace['events'][2:] if e['tool'] == 'google_drive.list_folder'
                     and e['arguments']['url'].endswith(m.INBOX_FOLDER))
        next(r for r in after['result']['structuredContent']['files'] if r['id'] == ident)['id'] = 'wrong-id'
        with self.assertRaisesRegex(ValueError, 'MISSING_OR_DUPLICATE_NAME'):
            self.verify()

    def test_raw_response_id_must_match_requested_id(self):
        _, _, raw, _ = self.early_readback()
        raw['result']['structuredContent']['id'] = 'foreign'
        with self.assertRaisesRegex(ValueError, 'EVENT_RAW_READBACK_MISSING'):
            self.verify()

    def test_new_metadata_invalidates_provisional_raw(self):
        import copy
        _, metadata, _, after = self.early_readback()
        self.trace['events'].insert(self.trace['events'].index(after), copy.deepcopy(metadata))
        with self.assertRaisesRegex(ValueError, 'PACKET_PUBLISHED_BEFORE_RAW_READBACK'):
            self.verify()

    def test_packet_cannot_publish_before_early_readback_is_confirmed(self):
        _, _, _, after = self.early_readback()
        self.trace['events'].remove(after)
        self.trace['events'].append(after)
        with self.assertRaisesRegex(ValueError, 'PACKET_PUBLISHED_BEFORE_RAW_READBACK'):
            self.verify()

    def test_upload_identity_and_write_scope_stay_strict(self):
        import copy
        upload, _, _, _ = self.early_readback()
        original = copy.deepcopy(upload)
        for patch in ({'parent_folder_id': 'outside'}, {'parent_folder_id': next(iter(m.DENIED_FOLDERS))},
                      {'file_name': 'unplanned'}, {'file_uri': '/outside'}, {'addParents': 'outside'}):
            with self.subTest(patch=patch):
                upload['arguments'] = {**original['arguments'], **patch}
                with self.assertRaises(ValueError):
                    self.verify()
        upload['arguments'] = original['arguments']
        upload['result']['structuredContent']['id'] = 'foreign'
        with self.assertRaisesRegex(ValueError, 'EVENT_UPLOAD_ID_MISMATCH'):
            self.verify()


class CycleTest(unittest.TestCase):
    def test_local_missing_method_reaches_real_receipt_verifier_and_cannot_hide_reason(self):
        helper_spec=importlib.util.spec_from_file_location('local_method_route',Path(__file__).with_name('drive-agent-route.test.py'))
        helper=importlib.util.module_from_spec(helper_spec);helper_spec.loader.exec_module(helper)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            ready,delivered,_=helper.external_replay(root,missing_local_method='method/app-card-rules.md')
            self.assertEqual(m.verify_upload_receipt(ready,delivered)['status'],'DONE')
            final_path=Path(delivered['final_manifest_path']);final=json.loads(final_path.read_text())
            note=next(row for row in final['files'] if row['source']=='generated routing note')
            target=Path(note['local_path'])
            gap=final['method_gaps'][0]
            self.assertIn('本機 method 原件缺檔',gap['reason'])
            target.write_text(target.read_text().replace(gap['reason'],'reason hidden'))
            note.update(bytes=target.stat().st_size,sha256=helper.sha(target.read_bytes()))
            final_path.write_text(json.dumps(final))
            delivered['final_manifest_sha256']=helper.sha(final_path.read_bytes())
            for witness in delivered['verified_files']:
                if witness['local_path']==str(target): witness.update(bytes=note['bytes'],sha256=note['sha256'],readback_sha256=note['sha256'])
            with self.assertRaisesRegex(ValueError,'METHOD_GAPS_ROUTING_NOTE_MISSING'):
                m.verify_upload_receipt(ready,delivered)

    def test_status_same_id_update_is_allowed_in_both_feeds_but_originals_stay_immutable(self):
        helper_spec = importlib.util.spec_from_file_location('status_route_fixture', Path(__file__).with_name('drive-agent-route.test.py'))
        helper = importlib.util.module_from_spec(helper_spec); helper_spec.loader.exec_module(helper)
        import base64, copy
        for number in (1,2):
            with self.subTest(feed=number), tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp);ready,delivered,_=helper.external_replay(root,episode='ep70',date='2026-11-06',slot='fri')
                final=json.loads(Path(delivered['final_manifest_path']).read_text())
                packet=final['files'][-1];before=Path(packet['local_path']).read_bytes()
                final['feed_number']=number
                if number==1: before=(helper.FIXTURES/'ep67-packet.raw.json').read_bytes()
                if number==2:
                    final['previous_feed_packet_sha256']=helper.sha(before)
                    value=json.loads(before);value['feed_number']=2
                    raw=json.dumps(value).encode();Path(packet['local_path']).write_bytes(raw)
                    packet.update(bytes=len(raw),sha256=helper.sha(raw))
                    delivered['verified_files'][-1].update(bytes=len(raw),sha256=helper.sha(raw),readback_sha256=helper.sha(raw))
                status=root/'projected-status.json';status.write_bytes(b'{"schema":"feed-status/v1","attempts":[]}')
                row={'source':'generated feed status','local_path':str(status),'file_name':'feed-status.json',
                     'mime_type':'application/json','folder_id':m.INBOX_FOLDER,'operation':'update_or_create_unique',
                     'publish_last':False,'bytes':status.stat().st_size,'sha256':helper.sha(status.read_bytes())}
                final['files'].insert(-1,row)
                delivered['verified_files'].insert(-1,dict(local_path=str(status),drive_id='fixture-status',
                    bytes=row['bytes'],sha256=row['sha256'],readback_sha256=row['sha256']))
                witnesses=delivered['verified_files']+delivered['verified_methods']
                ids={r['local_path']:w['drive_id'] for r,w in zip(final['files']+final['method_candidates'],witnesses)}
                rows=final['files'][:-1]+final['method_candidates']+final['files'][-1:]
                trace=helper.upload_events(ready,rows,ids,before_packet=before)
                index=next(i for i,e in enumerate(trace['events']) if e['tool']=='google_drive.fetch' and '/fixture-status/' in e['arguments']['url'])
                fetch=copy.deepcopy(trace['events'][index]);meta=copy.deepcopy(trace['events'][index-1])
                trace['events'][index-1]['result']['structuredContent']['size']='2'
                trace['events'][index]['result']['structuredContent'].update(b64_string=base64.b64encode(b'{}').decode(),file_size_bytes=2)
                trace['events'][index+1:index+1]=[{'tool':'google_drive.update_file',
                    'arguments':{'fileId':'fixture-status','file_uri':str(status),'mime_type':'application/json'},
                    'result':{'structuredContent':{'id':'fixture-status'}}},meta,fetch]
                delivered['external_mutations']=2;helper.change_trace(delivered,trace)
                m.verify_upload_events(ready,delivered,final)
                row['source']='ep70/original.json'
                with self.assertRaisesRegex(ValueError,'EVENT_RAW_BYTES_MISMATCH|IMMUTABLE_SOURCE_UPDATE'):
                    m.verify_upload_events(ready,delivered,final)

    def test_environment_error_is_durable_before_any_collection_or_upload(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            with patch.object(m, 'require_development_host', side_effect=SystemExit('DEVELOPMENT_HOST_REQUIRED')):
                with self.assertRaisesRegex(SystemExit, 'DEVELOPMENT_HOST_REQUIRED'):
                    m.main(['--state-root',str(root/'state'),'--run-root',str(root/'runs')])
            rows=json.loads((root/'state/inbox/feed-status.json').read_text())['attempts']
            self.assertEqual([row['phase'] for row in rows], ['environment','environment'])
            self.assertEqual(rows[-1]['error'], 'DEVELOPMENT_HOST_REQUIRED')
            self.assertFalse(rows[-1]['unknown_write'])

    def method_fixture(self, root, names):
        folder = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
        rows = []
        for name in names:
            path = root / name
            path.write_bytes(b'local rule\n')
            rows.append({'file_name': name, 'folder_id': folder, 'local_path': str(path),
                         'bytes': 11, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'mime_type': 'text/markdown'})
        note = root / 'START-HERE.md'; note.write_text('original routing note\n')
        manifest = root / 'upload-manifest.json'
        manifest.write_text(json.dumps({'method_candidates': rows, 'files': [{
            'source': 'generated routing note', 'local_path': str(note), 'folder_id': '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ',
            'bytes': note.stat().st_size, 'sha256': hashlib.sha256(note.read_bytes()).hexdigest()}]}))
        return {'status': 'READY', 'episode': 'ep69', 'manifest': str(manifest),
                'manifest_sha256': hashlib.sha256(manifest.read_bytes()).hexdigest()}

    def remote(self, names, raw=b'local rule\n'):
        folder = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
        class ReadOnlyDrive:
            def listing(self, ident):
                assert ident == folder
                return {'files': [{'id': 'id-' + str(i), 'title': n} for i, n in enumerate(names)]}
            def metadata(self, ident):
                i = int(ident.split('-')[1])
                return {'id': ident, 'title': names[i], 'parent_ids': [folder], 'mime_type': 'text/markdown',
                        'raw_sha256': hashlib.sha256(b'local rule\n').hexdigest()}
            def raw(self, meta): return raw
            def close(self): pass
        return ReadOnlyDrive()

    def test_required_method_gate_blocks_before_any_upload_even_without_brief(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); ready = self.method_fixture(root, ['editorial-method.md'])
            mutations = []
            with patch.object(m, 'feed_reader', return_value=self.remote([]), create=True):
                result = m.execute_once(root / 'state', 'slot', {}, lambda: ready,
                    lambda r: mutations.append('inbox write') or {'status': 'DONE', 'episode': 'ep69'})
            self.assertEqual(result['status'], 'STOPPED')
            self.assertEqual(mutations, [])
            self.assertIn('METHOD_EXISTING_UNIQUE_REQUIRED', result['reason'])

    def test_method_preflight_retries_transport_reads_then_uploads_once(self):
        for seam in ('listing', 'metadata', 'raw'):
            with self.subTest(seam=seam), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); ready = self.method_fixture(root, ['editorial-method.md'])
                drive = self.remote(['editorial-method.md']); original = getattr(drive, seam)
                uploads = []
                with patch.object(drive, seam, side_effect=[TimeoutError('temporary read'),
                        original(m.METHOD_FOLDER if seam == 'listing' else 'id-0' if seam == 'metadata'
                                 else {'id': 'id-0'})]) as read, \
                        patch.object(m, 'feed_reader', return_value=drive), patch.object(m.time, 'sleep') as sleep:
                    result = m.execute_once(root / 'state', 'slot', {}, lambda: ready,
                        lambda packet: uploads.append(packet) or {'status': 'DONE', 'episode': 'ep69'})
                self.assertEqual(result['status'], 'DONE')
                self.assertEqual(read.call_count, 2)
                sleep.assert_called_once_with(0.25)
                self.assertEqual(len(uploads), 1)

    def test_method_preflight_three_transport_errors_stop_with_named_stage(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); ready = self.method_fixture(root, ['editorial-method.md'])
            uploads = []
            with patch.object(m, 'feed_reader', side_effect=RuntimeError('BOUNDED_RPC_METADATA_DEADLINE')) as read, \
                    patch.object(m.time, 'sleep') as sleep:
                result = m.execute_once(root / 'state', 'slot', {}, lambda: ready, uploads.append)
            self.assertEqual((result['status'], result['stage']), ('STOPPED', 'method_preflight'))
            self.assertEqual(read.call_count, 3)
            self.assertEqual([call.args[0] for call in sleep.call_args_list], [0.25, 0.5])
            self.assertEqual(uploads, [])
            saved = json.loads((root / 'state/slot.json').read_text())
            self.assertEqual(saved['stage'], 'method_preflight')
            self.assertEqual(m.execute_once(root / 'state', 'slot', {}, lambda: ready, uploads.append)['status'], 'ALREADY_STOPPED')

    def test_method_preflight_deterministic_errors_do_not_retry(self):
        for message in ('LIST_INCOMPLETE', 'LIST_LIMIT_REACHED', 'METHOD_EXISTING_UNIQUE_REQUIRED',
                        'METHOD_LOCAL_BYTES_DRIFT', 'DRIVE_TOOL_ERROR', 'RPC_ERROR_CODE_-32602'):
            with self.subTest(message=message), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); ready = self.method_fixture(root, ['editorial-method.md'])
                error = RuntimeError(message) if message.startswith('RPC_') else ValueError(message)
                with patch.object(m, 'feed_reader', side_effect=error) as read, \
                        patch.object(m.time, 'sleep') as sleep:
                    result = m.execute_once(root / 'state', 'slot', {}, lambda: ready, self.fail)
                self.assertEqual((result['status'], result['stage']), ('STOPPED', 'method_preflight'))
                self.assertEqual(read.call_count, 1)
                sleep.assert_not_called()

    def test_native_raw_bytes_override_claimed_sha_and_gate_reaches_upload(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); ready = self.method_fixture(root, ['editorial-method.md'])
            seen = []
            def upload(r):
                seen.append(r['method_plan']['methods'][0])
                return {'status': 'DONE', 'episode': 'ep69'}
            with patch.object(m, 'feed_reader', return_value=self.remote(['editorial-method.md'], b'old remote rule'), create=True):
                result = m.execute_once(root / 'state', 'slot', {}, lambda: ready, upload)
            self.assertEqual(result['status'], 'DONE')
            self.assertEqual(seen[0]['operation'], 'update')
            self.assertEqual(seen[0]['before_sha256'], hashlib.sha256(b'old remote rule').hexdigest())
            self.assertEqual(Path(seen[0]['before_path']).read_bytes(), b'old remote rule')

    def test_missing_three_new_rules_delivers_packet_and_durable_done_with_gaps(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            names = ['app-card-rules.md', 'app-writing-rules.md', 'delivery-contract.md']
            ready = self.method_fixture(root, ['editorial-method.md', *names])
            original = Path(ready['manifest']).read_bytes(); uploads = []
            def upload(r):
                manifest = json.loads(Path(r['manifest']).read_bytes())
                self.assertEqual([g['file_name'] for g in manifest['method_gaps']], names)
                note = Path(manifest['files'][0]['local_path']).read_text()
                self.assertIn('規則未接線', note)
                for name in names: self.assertIn(name, note)
                first_screen = note.split('## 固定單元必備原件')[0]
                for name in names: self.assertIn(name, first_screen)
                self.assertFalse(manifest['research_ready'])
                uploads.append(r)
                return {'status': 'DONE', 'episode': 'ep69'}
            with patch.object(m, 'feed_reader', return_value=self.remote(['editorial-method.md']), create=True):
                result = m.execute_once(root / 'state', 'slot', {}, lambda: ready, upload)
                second = m.execute_once(root / 'state', 'slot', {}, lambda: ready, upload)
            self.assertEqual(result['status'], 'DONE')
            self.assertEqual(second['status'], 'ALREADY_DONE')
            self.assertEqual(result['method_gaps'], uploads[0]['method_plan']['method_gaps'])
            self.assertEqual(json.loads((root / 'state/slot.json').read_text())['method_gaps'], result['method_gaps'])
            self.assertEqual(len(uploads), 1)
            self.assertEqual(Path(ready['manifest']).read_bytes(), original)

    def test_feed_status_retains_prepare_stop_then_records_upload_intent_and_outcome(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root/'state'
            identity = {'date':'2026-11-18', 'slot':'wed', 'episode':'ep73'}
            stopped = m.execute_once(state, 'first', identity, lambda: {'status':'STOPPED',
                'reason': ('SOURCE_REQUIRED_MISSING: ep73/cowork/brief.research.json https://fixture:fake-password@bridge.invalid Bearer fake-token\n'
                           'AGENT_BRIDGE_REMOTE_PIN=fake-pin\n"AGENT_BRIDGE_DASHBOARD_PIN": "fake-dashboard"\n'
                           'Set-Cookie: sid=fake-cookie; csrf=fake-csrf\nCookie: sid=fake-session\nAuthorization: Basic fake-basic'),
                'gaps':['ep73/cowork/brief.research.json']}, self.fail)
            self.assertEqual(stopped['status'], 'STOPPED')
            ready = self.method_fixture(root, [])
            ready['episode'] = 'ep73'
            def upload(packet):
                manifest = json.loads(Path(packet['manifest']).read_text())
                row = next(row for row in manifest['files'] if row['file_name']=='feed-status.json')
                self.assertEqual(row['operation'], 'update_or_create_unique')
                self.assertFalse(row['publish_last'])
                value = json.loads(Path(row['local_path']).read_text())
                self.assertNotIn('fake-', json.dumps(value))
                self.assertTrue(value['attempts'][-1]['unknown_write'])
                self.assertEqual(value['attempts'][-1]['phase'], 'upload')
                return {'status':'DONE','episode':'ep73'}
            result = m.execute_once(state, 'second', identity, lambda: ready, upload)
            self.assertEqual(result['status'], 'DONE')
            ledger = json.loads((state/'inbox/feed-status.json').read_text())
            self.assertNotIn('fake-', json.dumps(ledger))
            self.assertTrue(any(a['result']=='STOPPED' and 'SOURCE_REQUIRED_MISSING' in a['error'] for a in ledger['attempts']))
            self.assertEqual(ledger['attempts'][-1]['result'], 'DONE')
            before = (state/'first.json').read_bytes()
            m.execute_once(state, 'first', identity, self.fail, self.fail)
            self.assertEqual((state/'first.json').read_bytes(), before)

    def test_freezing_legacy_history_redacts_without_modifying_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            history = m.feed_status.FeedStatus(root/'state', date='2026-11-27', slot='fri')
            history.record('collect', 'ERROR')
            legacy = json.loads(history.path.read_bytes())
            legacy['attempts'][0]['error'] = 'Set-Cookie: sid=fixture-legacy-secret'
            history.path.write_text(json.dumps(legacy))
            ready = self.method_fixture(root, [])
            m.attach_feed_status(ready, history)
            self.assertIn('fixture-legacy-secret', history.path.read_text())
            snapshot = Path(ready['manifest']).with_name('feed-status-upload.json').read_text()
            self.assertNotIn('fixture-legacy-secret', snapshot)
            self.assertIn('Set-Cookie: [REDACTED]', snapshot)

    def test_duplicate_new_rule_still_blocks_upload(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); ready = self.method_fixture(root, ['app-card-rules.md'])
            writes = []
            with patch.object(m, 'feed_reader', return_value=self.remote(['app-card-rules.md'] * 2), create=True):
                result = m.execute_once(root / 'state', 'slot', {}, lambda: ready,
                    lambda r: writes.append(r) or {'status': 'DONE', 'episode': 'ep69'})
            self.assertEqual(result['status'], 'STOPPED')
            self.assertEqual(writes, [])

    def test_missing_new_method_receipt_completes_but_cannot_hide_gaps_or_change_existing_id(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            ready = self.method_fixture(root, ['editorial-method.md', 'app-card-rules.md'])
            packet = root / 'session-packet.json'
            packet_raw = b'{"episode":"ep69","air_date":"2026-11-04","slot":"wed","data_as_of":"2026-11-04","phase":"writing"}\n'
            packet.write_bytes(packet_raw)
            original = json.loads(Path(ready['manifest']).read_bytes())
            packet_row = {'source': 'registry + verified source period', 'local_path': str(packet),
                'folder_id': '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ', 'bytes': packet.stat().st_size,
                'sha256': hashlib.sha256(packet.read_bytes()).hexdigest(), 'publish_last': True,
                'file_id': '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt'}
            packet_row.update(file_name='session-packet.json', mime_type='application/json')
            original['files'][0].update(file_name='START-HERE.md', mime_type='text/markdown')
            original['files'].append(packet_row)
            Path(ready['manifest']).write_text(json.dumps(original))
            ready['manifest_sha256'] = hashlib.sha256(Path(ready['manifest']).read_bytes()).hexdigest()
            with patch.object(m, 'feed_reader', return_value=self.remote(['editorial-method.md'])):
                ready = m.preflight_upload(ready)
            final = json.loads(Path(ready['manifest']).read_bytes())
            note = root / 'START-HERE-final.md'
            note.write_bytes(Path(final['files'][0]['local_path']).read_bytes() + '週評缺件：fixture\n'.encode())
            final['files'][0].update(local_path=str(note), bytes=note.stat().st_size,
                                     sha256=hashlib.sha256(note.read_bytes()).hexdigest())
            final_path = root / 'final-upload-manifest.json'; final_path.write_text(json.dumps(final))
            method = final['method_candidates'][0]
            delivered = {'status': 'DONE', 'episode': 'ep69', 'source_manifest_sha256': ready['manifest_sha256'],
                'final_manifest_path': str(final_path), 'final_manifest_sha256': hashlib.sha256(final_path.read_bytes()).hexdigest(),
                'packet_id': packet_row['file_id'], 'packet_raw_sha256': packet_row['sha256'], 'external_mutations': 1,
                'method_gaps': ready['method_plan']['method_gaps'],
                'verified_files': [dict(local_path=r['local_path'], bytes=r['bytes'], sha256=r['sha256'],
                    readback_sha256=r['sha256'], drive_id=r.get('file_id', 'inbox-' + str(i))) for i, r in enumerate(final['files'])],
                'verified_methods': [dict(file_name=method['file_name'], file_id='id-0', drive_id='id-0',
                    before_sha256=method['sha256'], bytes=method['bytes'], sha256=method['sha256'], readback_sha256=method['sha256'])]}
            helper_spec = importlib.util.spec_from_file_location('drive_route_fixture',
                Path(__file__).with_name('drive-agent-route.test.py'))
            helper = importlib.util.module_from_spec(helper_spec); helper_spec.loader.exec_module(helper)
            rows = final['files'][:-1] + [method] + final['files'][-1:]
            ids = {r['local_path']: r['drive_id'] for r in delivered['verified_files']}
            ids[method['local_path']] = 'id-0'
            trace = helper.upload_events(ready, rows, ids)
            delivered['event_log_path'] = str(root / 'drive-events.json')
            helper.change_trace(delivered, trace)
            self.assertEqual(m.verify_upload_receipt(ready, delivered)['status'], 'DONE')
            for ident in ('unplanned-method-id', 'gap-app-card-id'):
                altered = json.loads(json.dumps(trace))
                altered['events'].insert(0, {'tool': 'google_drive.update_file',
                    'arguments': {'fileId': ident}, 'result': {'structuredContent': {}}})
                helper.change_trace(delivered, altered)
                with self.assertRaisesRegex(ValueError, 'EVENT_MUTATION_OUTSIDE_SCOPE_OR_REPEATED'):
                    m.verify_upload_receipt(ready, delivered)
            helper.change_trace(delivered, trace)
            with self.assertRaisesRegex(ValueError, 'METHOD_GAPS_RECEIPT_MISMATCH'):
                m.verify_upload_receipt(ready, {**delivered, 'method_gaps': []})
            with self.assertRaisesRegex(ValueError, 'METHOD_READBACK_INCOMPLETE'):
                m.verify_upload_receipt(ready, {**delivered, 'verified_methods': []})
            preserved_note = note.read_bytes()
            note.write_text('週評缺件：fixture\n')
            final['files'][0].update(bytes=note.stat().st_size, sha256=hashlib.sha256(note.read_bytes()).hexdigest())
            final_path.write_text(json.dumps(final))
            hidden = json.loads(json.dumps(delivered))
            hidden['final_manifest_sha256'] = hashlib.sha256(final_path.read_bytes()).hexdigest()
            hidden['verified_files'][0].update(bytes=note.stat().st_size, sha256=final['files'][0]['sha256'],
                                               readback_sha256=final['files'][0]['sha256'])
            with self.assertRaisesRegex(ValueError, 'METHOD_GAPS_ROUTING_NOTE_MISSING'):
                m.verify_upload_receipt(ready, hidden)
            note.write_bytes(preserved_note)
            final['files'][0].update(bytes=note.stat().st_size, sha256=hashlib.sha256(note.read_bytes()).hexdigest())
            final_path.write_text(json.dumps(final))
            delivered['verified_methods'][0]['file_id'] = 'wrong-id'
            with self.assertRaisesRegex(ValueError, 'METHOD_READBACK_INCOMPLETE'):
                m.verify_upload_receipt(ready, delivered)
            self.assertEqual(packet.read_bytes(), packet_raw)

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
            for bad in [dict(inventory, complete=False),
                        dict(inventory, files=files + [files[0]])]:
                with self.assertRaises(ValueError):
                    m.plan_method_updates(manifest, bad)

    def test_missing_required_remote_method_cli_stops_without_create(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); ready = self.method_fixture(root, ['editorial-method.md'])
            output = io.StringIO()
            with patch.object(m, 'feed_reader', return_value=self.remote([])), contextlib.redirect_stdout(output):
                code = m.main(['--method-update-manifest', ready['manifest']])
            self.assertEqual(code, 3)
            receipt = json.loads(output.getvalue())
            self.assertEqual(receipt['status'], 'STOPPED')
            self.assertEqual(receipt['external_mutations'], 0)
            self.assertIn('METHOD_EXISTING_UNIQUE_REQUIRED', receipt['reason'])
    def test_upload_event_listing_uses_shared_completeness_rules(self):
        spec = importlib.util.spec_from_file_location('route_replay', Path(__file__).with_name('drive-agent-route.test.py'))
        replay = importlib.util.module_from_spec(spec); spec.loader.exec_module(replay)
        with tempfile.TemporaryDirectory() as tmp:
            ready, receipt, trace = replay.external_replay(Path(tmp))
            for event in trace['events']:
                if event['tool'] == 'google_drive.list_folder':
                    event['result']['structuredContent'].pop('complete', None)
            replay.change_trace(receipt, trace)
            self.assertEqual(m.verify_upload_receipt(ready, receipt)['status'], 'DONE')
            event = next(e for e in trace['events'] if e['tool'] == 'google_drive.list_folder')
            page = event['result']['structuredContent']
            for flag in m.drive_listing.FLAGS:
                with self.subTest(flag=flag):
                    page[flag] = True
                    replay.change_trace(receipt, trace)
                    with self.assertRaisesRegex(ValueError, 'EVENT_LIST_INCOMPLETE'):
                        m.verify_upload_receipt(ready, receipt)
                    del page[flag]
            for complete in (None, False, 1, 'true'):
                page['complete'] = complete
                replay.change_trace(receipt, trace)
                with self.subTest(complete=complete), self.assertRaisesRegex(ValueError, 'EVENT_LIST_INCOMPLETE'):
                    m.verify_upload_receipt(ready, receipt)
            page['complete'] = True
            replay.change_trace(receipt, trace)
            self.assertEqual(m.verify_upload_receipt(ready, receipt)['status'], 'DONE')
            page['files'].append(None)
            replay.change_trace(receipt, trace)
            with self.assertRaisesRegex(ValueError, 'EVENT_LIST_INCOMPLETE'):
                m.verify_upload_receipt(ready, receipt)

    def test_upload_event_verifier_rejects_duplicate_listing_ids(self):
        spec = importlib.util.spec_from_file_location('route_replay', Path(__file__).with_name('drive-agent-route.test.py'))
        replay = importlib.util.module_from_spec(spec); spec.loader.exec_module(replay)
        with tempfile.TemporaryDirectory() as tmp:
            ready, receipt, trace = replay.external_replay(Path(tmp))
            self.assertEqual(m.verify_upload_receipt(ready, receipt)['status'], 'DONE')
            event = next(e for e in trace['events'] if e['tool'] == 'google_drive.list_folder')
            rows = event['result']['structuredContent']['files']
            rows.extend([{'id': 'duplicate-unused-id', 'title': 'unused-a'},
                         {'id': 'duplicate-unused-id', 'title': 'unused-b'}])
            replay.change_trace(receipt, trace)
            with self.assertRaisesRegex(ValueError, 'EVENT_LIST_INCOMPLETE'):
                m.verify_upload_receipt(ready, receipt)

    def test_upload_event_listing_boundaries_and_top_k_pin(self):
        spec = importlib.util.spec_from_file_location('route_replay', Path(__file__).with_name('drive-agent-route.test.py'))
        replay = importlib.util.module_from_spec(spec); spec.loader.exec_module(replay)
        with tempfile.TemporaryDirectory() as tmp:
            ready, receipt, trace = replay.external_replay(Path(tmp))
            event = next(e for e in trace['events'] if e['tool'] == 'google_drive.list_folder')
            original = list(event['result']['structuredContent']['files'])
            for top_k, count, accepted in ((100, 99, True), (100, 100, False), (1000, 100, False), (1000, 99, False)):
                event['arguments']['top_k'] = top_k
                event['result']['structuredContent'] = {'files': original + [
                    {'id': 'irrelevant-'+str(i), 'title': 'other-'+str(i)} for i in range(count-len(original))]}
                replay.change_trace(receipt, trace)
                with self.subTest(top_k=top_k, count=count):
                    if accepted: self.assertEqual(m.verify_upload_receipt(ready, receipt)['status'], 'DONE')
                    else:
                        with self.assertRaisesRegex(ValueError, 'EVENT_LIST_INCOMPLETE'):
                            m.verify_upload_receipt(ready, receipt)

    def test_upload_event_expansion_accepts_155_and_rejects_incomplete_or_drifting_scan(self):
        import copy
        spec=importlib.util.spec_from_file_location('route_replay',Path(__file__).with_name('drive-agent-route.test.py'))
        replay=importlib.util.module_from_spec(spec);spec.loader.exec_module(replay)
        with tempfile.TemporaryDirectory() as tmp:
            ready,receipt,trace=replay.external_replay(Path(tmp))
            index=next(i for i,e in enumerate(trace['events']) if e['tool']=='google_drive.list_folder')
            first=trace['events'][index]
            original=first['result']['structuredContent']['files']
            expanded=original+[{'id':'filler-'+str(i),'title':'irrelevant-'+str(i)} for i in range(155-len(original))]
            first['result']['structuredContent']={'files':expanded[:100]}
            second=copy.deepcopy(first);second['arguments']['top_k']=200
            second['result']['structuredContent']={'files':expanded}
            trace['events'].insert(index+1,second)
            replay.change_trace(receipt,trace)
            self.assertEqual(m.verify_upload_receipt(ready,receipt)['status'],'DONE')
            second['result']['structuredContent']['truncated']=True
            replay.change_trace(receipt,trace)
            with self.assertRaisesRegex(ValueError,'EVENT_LIST_INCOMPLETE'):m.verify_upload_receipt(ready,receipt)
            second['result']['structuredContent']={'files':expanded[1:]}
            replay.change_trace(receipt,trace)
            with self.assertRaisesRegex(ValueError,'EVENT_LIST_INCOMPLETE'):m.verify_upload_receipt(ready,receipt)

    def test_jp60_relist_at_200_after_proven_191_matches_real_fri2_order(self):
        # 2026-11-20 fri-2 (EVENT_LIST_INCOMPLETE): the inbox held 191 files; the model listed
        # 100 (full) -> 200 (191, complete), then relisted directly at 200 after every upload
        # (192..198). A folder already proven complete in this run may restart at the smallest
        # scan limit above that proven count; everything else stays strict.
        import copy
        spec=importlib.util.spec_from_file_location('route_replay',Path(__file__).with_name('drive-agent-route.test.py'))
        replay=importlib.util.module_from_spec(spec);spec.loader.exec_module(replay)
        with tempfile.TemporaryDirectory() as tmp:
            ready,receipt,trace=replay.external_replay(Path(tmp))
            base=copy.deepcopy(trace['events'])
            index=next(i for i,e in enumerate(base) if e['tool']=='google_drive.list_folder')
            first=base[index]
            self.assertTrue(first['arguments']['url'].endswith(m.INBOX_FOLDER))
            original=first['result']['structuredContent']['files']
            grown=original+[{'id':'filler-%03d'%i,'title':'irrelevant-%03d'%i} for i in range(205-len(original))]
            def scan(top_k,files):
                event=copy.deepcopy(first);event['arguments']['top_k']=top_k
                event['result']['structuredContent']={'files':files};return event
            def verify(head,tail=()):
                events=copy.deepcopy(base);events[index:index+1]=list(head)
                at=next(i for i,e in enumerate(events) if e['tool']=='google_drive.get_file_metadata' and e['arguments']['fileId']==replay.PACKET)
                events[at:at]=list(tail);trace['events']=events
                replay.change_trace(receipt,trace)
                return m.verify_upload_receipt(ready,receipt)
            proven=[scan(100,grown[:100]),scan(200,grown[:191])]
            real=[scan(200,grown[:n]) for n in range(192,199)]
            self.assertEqual(verify(proven+real[:3],real[3:])['status'],'DONE')
            # A full relist still has to widen to the next limit before it counts.
            self.assertEqual(verify(proven,[scan(200,grown[:200]),scan(400,grown[:201])])['status'],'DONE')
            negatives={
                'first listing of the folder at 200':([scan(200,grown[:191])],()),
                'relist dropped an id from the proven listing':(proven,[scan(200,grown[1:193])]),
                'relist returned fewer rows than proven':(proven,[scan(200,grown[:150])]),
                'relist jumped past 200 to 400':(proven,[scan(400,grown[:192])]),
                'relist full at 200 then no widening':(proven,[scan(200,grown[:200])]),
                'relist above top_k':(proven,[scan(200,grown[:201])]),
                'relist flagged truncated':(proven,[dict(scan(200,grown[:192]),result={'structuredContent':{'files':grown[:192],'truncated':True}})]),
            }
            for name,(head,tail) in negatives.items():
                with self.subTest(name),self.assertRaisesRegex(ValueError,'EVENT_LIST_INCOMPLETE'):
                    verify(head,tail)

    def test_144_new_original_uploads_and_all_raw_readbacks_gate_packet_after_expansion(self):
        import copy,base64
        spec=importlib.util.spec_from_file_location('route_replay',Path(__file__).with_name('drive-agent-route.test.py'))
        replay=importlib.util.module_from_spec(spec);spec.loader.exec_module(replay)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);ready,receipt,trace=replay.external_replay(root)
            source=Path(ready['manifest']);original=json.loads(source.read_bytes())
            final_path=Path(receipt['final_manifest_path']);final=json.loads(final_path.read_bytes())
            extra=[];witnesses=[];uploads=[];readbacks=[]
            for i in range(144):
                local=source.parent/('synthetic-original-%03d.json'%i);raw=json.dumps({'synthetic_offline_original':i}).encode();local.write_bytes(raw)
                ident='extra-'+str(i)
                row={'source':'ep69/'+local.name,'local_path':str(local),'file_name':local.name,'folder_id':m.INBOX_FOLDER,
                     'mime_type':'application/json','bytes':len(raw),'sha256':m.hashlib.sha256(raw).hexdigest(),'publish_last':False}
                extra.append(row);witnesses.append({'local_path':str(local),'drive_id':ident,'bytes':len(raw),'sha256':row['sha256'],'readback_sha256':row['sha256']})
                uploads.append({'tool':'google_drive.upload_file','arguments':{'file_uri':str(local),'file_name':local.name,
                                'parent_folder_id':m.INBOX_FOLDER,'mime_type':row['mime_type']},'result':{'structuredContent':{'id':ident}}})
                readbacks.extend([{'tool':'google_drive.get_file_metadata','arguments':{'fileId':ident},'result':{'structuredContent':{
                        'id':ident,'title':local.name,'parent_ids':[m.INBOX_FOLDER],'mime_type':row['mime_type'],'size':str(len(raw))}}},
                    {'tool':'google_drive.fetch','arguments':{'url':'https://drive.google.com/file/d/'+ident+'/view','download_raw_file':True,'include_base64':True},
                     'result':{'structuredContent':{'b64_string':base64.b64encode(raw).decode(),'file_size_bytes':len(raw)}}}])
            for value,p in [(original,source),(final,final_path)]:
                value['files'][-1:-1]=extra;p.write_text(json.dumps(value))
            ready['manifest_sha256']=m.hashlib.sha256(source.read_bytes()).hexdigest()
            receipt.update(source_manifest_sha256=ready['manifest_sha256'],final_manifest_sha256=m.hashlib.sha256(final_path.read_bytes()).hexdigest(),external_mutations=145)
            receipt['verified_files'][-1:-1]=witnesses
            trace['source_manifest_sha256']=ready['manifest_sha256']
            initial=next(e for e in trace['events'] if e['tool']=='google_drive.list_folder')
            all_rows=initial['result']['structuredContent']['files']+[{'id':w['drive_id'],'name':r['file_name']} for r,w in zip(extra,witnesses)]
            full=copy.deepcopy(initial);full['result']['structuredContent']={'files':all_rows[:100]}
            expanded=copy.deepcopy(initial);expanded['arguments']['top_k']=200;expanded['result']['structuredContent']={'files':all_rows}
            at=next(i for i,e in enumerate(trace['events']) if e['tool']=='google_drive.get_file_metadata' and e['arguments']['fileId']==replay.PACKET)
            trace['events'][at:at]=uploads+[full,expanded]+readbacks
            replay.change_trace(receipt,trace)
            self.assertGreater(len(receipt['verified_files']),144)
            self.assertEqual(m.verify_upload_receipt(ready,receipt)['status'],'DONE')
            last=readbacks[-1];trace['events'].remove(last);replay.change_trace(receipt,trace)
            with self.assertRaisesRegex(ValueError,'PACKET_PUBLISHED_BEFORE_RAW_READBACK'):m.verify_upload_receipt(ready,receipt)

    def test_extra_listing_args_rejected_and_trailing_unneeded_partial_scan_cannot_be_ignored(self):
        import copy
        spec=importlib.util.spec_from_file_location('route_replay',Path(__file__).with_name('drive-agent-route.test.py'))
        replay=importlib.util.module_from_spec(spec);spec.loader.exec_module(replay)
        with tempfile.TemporaryDirectory() as tmp:
            ready,receipt,trace=replay.external_replay(Path(tmp))
            first=next(e for e in trace['events'] if e['tool']=='google_drive.list_folder')
            first['arguments']['page_token']='invented'
            replay.change_trace(receipt,trace)
            with self.assertRaisesRegex(ValueError,'EVENT_LIST_INCOMPLETE'):m.verify_upload_receipt(ready,receipt)
            del first['arguments']['page_token']
            # No method rows depend on this allowed folder, so the final pending-scan guard is essential.
            ids={r['file_id'] for r in receipt['verified_methods']}
            source=Path(ready['manifest']);final_path=Path(receipt['final_manifest_path'])
            for p in [source,final_path]:
                value=json.loads(p.read_bytes());value['method_candidates']=[];p.write_text(json.dumps(value))
            ready['manifest_sha256']=m.hashlib.sha256(source.read_bytes()).hexdigest()
            ready['method_plan']={'methods':[],'method_gaps':[]}
            receipt.update(source_manifest_sha256=ready['manifest_sha256'],final_manifest_sha256=m.hashlib.sha256(final_path.read_bytes()).hexdigest(),verified_methods=[])
            trace['source_manifest_sha256']=ready['manifest_sha256']
            trace['events']=[e for e in trace['events'] if e['arguments'].get('fileId') not in ids
                and not any('/'+ident+'/view' in e['arguments'].get('url','') for ident in ids)]
            replay.change_trace(receipt,trace);self.assertEqual(m.verify_upload_receipt(ready,receipt)['status'],'DONE')
            trace['events'].append({'tool':'google_drive.list_folder','arguments':{'url':'https://drive.google.com/drive/folders/'+m.METHOD_FOLDER,'top_k':100},
                'result':{'structuredContent':{'files':[{'id':'unused-'+str(i)} for i in range(100)]}}})
            replay.change_trace(receipt,trace)
            with self.assertRaisesRegex(ValueError,'EVENT_LIST_INCOMPLETE'):m.verify_upload_receipt(ready,receipt)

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
            ready = {**self.method_fixture(Path(tmp), []), 'episode': 'ep68'}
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
        self.assertEqual(m.slot_for(datetime.datetime(2026, 11, 6, 18, 39, tzinfo=m.TAIPEI)), ('2026-11-06', 'fri'))
        self.assertEqual(m.slot_for(datetime.datetime(2026, 11, 6, 18, 40, tzinfo=m.TAIPEI)), ('2026-11-06', 'fri'))
        self.assertEqual(m.slot_for(datetime.datetime(2026, 11, 6, 10, 40, tzinfo=datetime.timezone.utc)), ('2026-11-06', 'fri'))

    def test_market_closed_friday_still_feeds_and_only_the_clock_decides(self):
        # The show records on closed Fridays (2026-09-25, 10-09, 10-23), so the writer needs the packet.
        for day in ((2026, 10, 23), (2026, 12, 25), (2027, 1, 1)):
            now = datetime.datetime(*day, 15, 35, tzinfo=m.TAIPEI)
            self.assertIsNone(m.no_slot_receipt(now))
            self.assertEqual(m.no_slot_receipt(now.replace(hour=15, minute=34))['status'], 'NO_SLOT')
            with tempfile.TemporaryDirectory() as tmp:
                calls = []
                def prepare(*_, **__):
                    calls.append(1)
                    raise ValueError('synthetic stop after entering preparation')
                m.execute_slot(now, Path(tmp), prepare, lambda *_: self.fail('no upload'))
                self.assertEqual(calls, [1])
                self.assertFalse((Path(tmp) / 'noops').exists())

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

    def test_verify_only_friday_is_feed_slot_and_non_slot_day_stays_skipped(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            registry = root / 'episode-registry.json'
            registry.write_text(json.dumps({'active_episode': 'ep70', 'episodes': {
                'ep70': {'air_date': '2026-11-06', 'slot_type': 'fri', 'status': 'in_production'}}}))
            for day, label, slot, slot_result in [
                ('2026-11-06', '2026-11-06(Fri)', 'fri', {'status': 'FEED_SLOT'}),
                ('2026-11-05', '2026-11-05(Thu)', None, {'status': 'NO_SLOT', 'reason': 'NON_FEED_DAY', 'date': '2026-11-05', 'date_label': '2026-11-05(Thu)', 'external_mutations': 0})]:
                with self.subTest(day=label):
                    run = subprocess.run([sys.executable, str(Path(m.__file__)), '--verify-only', '--air-date', day,
                        '--registry', str(registry), '--source-root', str(root), '--state-root', str(root / 'state'),
                        '--run-root', str(root / 'runs')], capture_output=True, text=True)
                    self.assertEqual(run.returncode, 0, run.stderr)
                    receipt = json.loads(run.stdout)
                    self.assertEqual(receipt['slot_result'], slot_result)
                    self.assertEqual(receipt['slot'], slot)
                    self.assertEqual(receipt['date_label'], label)
                    self.assertEqual(receipt['external_mutations'], 0)
                    self.assertEqual(receipt['models'], 0)
                    if slot == 'fri':
                        self.assertEqual(receipt['selected_episode'], 'ep70')
                        self.assertEqual(receipt['blockers'], [])
                    self.assertEqual(sorted(p.name for p in root.iterdir()), ['episode-registry.json'])

    def test_one_successful_slot_does_not_reprepare_or_reupload_on_second_tick(self):
        with tempfile.TemporaryDirectory() as tmp:
            calls = []
            prepare = lambda date, slot: calls.append(('prepare', date, slot)) or self.method_fixture(Path(tmp), [])
            upload = lambda ready: calls.append(('upload', ready['episode'])) or {'status': 'DONE', 'episode': ready['episode'], 'packet_id': 'fixed'}
            now = datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI)
            self.assertEqual(m.execute_slot(now, Path(tmp), prepare, upload)['status'], 'DONE')
            self.assertEqual(m.execute_slot(now, Path(tmp), prepare, upload)['status'], 'ALREADY_DONE')
            self.assertEqual(calls, [('prepare', '2026-11-04', 'wed'), ('upload', 'ep69')])

    def test_zero_research_or_unknown_upload_stops_without_repeating(self):
        with tempfile.TemporaryDirectory() as tmp:
            calls = []
            now = datetime.datetime(2026, 11, 6, 15, 35, tzinfo=m.TAIPEI)
            prepare = lambda *_, **kwargs: calls.append('prepare') or {'status': 'STOPPED', 'reason': 'no research originals'}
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
        service, timer = configparser.ConfigParser(interpolation=None, strict=False), configparser.ConfigParser(strict=False)
        service.read(units / 'jcv-podcast-drive-feed.service')
        timer.read(units / 'jcv-podcast-drive-feed.timer')
        calendars = [line.split('=', 1)[1] for line in (units / 'jcv-podcast-drive-feed.timer').read_text().splitlines() if line.startswith('OnCalendar=')]
        self.assertEqual(sorted(calendars), ['Fri *-*-* 15:35:00 Asia/Taipei', 'Fri *-*-* 18:40:00 Asia/Taipei', 'Wed *-*-* 15:35:00 Asia/Taipei'])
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
            with self.assertRaisesRegex(ValueError, 'UPLOAD_EVENT_LOG_MISSING_OR_OUTSIDE_ATTEMPT'):
                m.verify_upload_receipt(ready, delivered)
            delivered['verified_files'][0]['readback_sha256'] = '0' * 64
            with self.assertRaisesRegex(ValueError, 'DRIVE_READBACK_INCOMPLETE'):
                m.verify_upload_receipt(ready, delivered)


class PrepareResumeTest(unittest.TestCase):
    now = datetime.datetime(2026, 11, 11, 18, 20, tzinfo=m.TAIPEI)
    key = '2026-11-11-wed'

    def fixture(self, root):
        def write(path, value):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(value) if not isinstance(value, str) else value)
            return {'path': str(path.resolve()), 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
        state = root / 'state'; old_run = root / 'runs' / self.key / 'original'
        old_run.mkdir(parents=True)
        log = write(old_run / '01-snapshot-plan.json',
            'Traceback (most recent call last):\nValueError: SOURCE_REQUIRED_MISSING: ep71/cowork/brief.research.json\n')
        witness = write(old_run / '01-snapshot-error.json', {'stage': 'plan', 'closedObserved': True,
            'exitCode': 1, 'isolated_output': log['path']})
        stopped = {'status': 'STOPPED', 'date': '2026-11-11', 'slot': 'wed', 'stage': 'prepare',
            'reason': 'READINESS_ERROR_STOP_SEE_LOG', 'preparation': {'status': 'STOPPED',
            'reason': 'READINESS_ERROR_STOP_SEE_LOG', 'pointer': {'status': 'STOPPED',
            'reason': 'READINESS_ERROR_STOP_SEE_LOG', 'episode': None, 'run': str(old_run.resolve()),
            'air_date': '2026-11-11', 'slot': 'wed', 'feed_number': 1, 'models': 0, 'external_mutations': 0}}}
        original = write(state / (self.key + '.json'), stopped)
        registry = {'active_episode': 'ep71', 'episodes': {'ep71': {'episode': 71, 'air_date': '2026-11-11',
            'slot_type': 'wed', 'status': 'in_production'}}}
        news = b'formal research original (fixture)\n'
        brief = {'episode': 'ep71', 'air_date': '2026-11-11', 'slot_type': 'wed', 'phase': 'research',
            'data_as_of': '2026-11-11', 'required_inputs': [{'role': 'news', 'path': 'ep71/news.md',
                'bytes': len(news), 'sha256': hashlib.sha256(news).hexdigest()}]}
        originals = {'episode-registry.json': json.dumps(registry).encode(), 'ep71/news.md': news,
            'ep71/cowork/brief.research.json': json.dumps(brief).encode()}
        snapshot = {'episode': 'ep71', 'active_episode': 'ep71', 'registry_entry': registry['episodes']['ep71'],
            'at_utc': '2026-11-11T10:17:00Z', 'identity': {'instance/name': 'jcv-dev',
            'project/project-id': 'jcv-dev-joyce-20260605'}, 'files': [{'path': name, 'bytes': len(raw),
            'sha256': hashlib.sha256(raw).hexdigest(), 'base64': m.base64.b64encode(raw).decode()}
            for name, raw in originals.items()]}
        snap = write(root / 'source-snapshot.json', snapshot)
        brief_sha = hashlib.sha256(originals['ep71/cowork/brief.research.json']).hexdigest()
        checker = write(root / 'checker.json', {'schema': 'drive-prepare-check/v1', 'episode': 'ep71',
            'air_date': '2026-11-11', 'brief_sha256': brief_sha, 'snapshot_sha256': snap['sha256'],
            'checked_at': '2026-11-11T10:18:00Z', 'exit_code': 0,
            'stdout': 'COWORK_BRIEF_PASS ep71 phase=research inputs=1 path=ep71/cowork/brief.research.json\n'})
        authority = write(root / 'source-order.md', 'fixture source owner authority; no live authorization')
        budget = write(root / 'accounting.json', {'schema': 'drive-prepare-accounting/v1',
            'source_id': 'original-source-order', 'owner': 'P3 feed/controller owner', 'key': self.key,
            'original_state_sha256': original['sha256'], 'authority': authority,
            'limits': {'service_starts': 2, 'prepare_resumes': 1, 'models': 3, 'external_mutations': 100},
            'used': {'service_starts': 2, 'prepare_resumes': 0, 'models': 0, 'external_mutations': 0},
            'reserve': {'service_starts': 0, 'prepare_resumes': 1, 'models': 3, 'external_mutations': 100}})
        request = {'schema': 'drive-prepare-resume/v1', 'key': self.key, 'episode': 'ep71',
            'original_state_sha256': original['sha256'], 'reason': 'Original brief supplied and checked',
            'runtime_sha256': hashlib.sha256(Path(m.__file__).read_bytes()).hexdigest(),
            'stop_witness': witness, 'stop_log': log, 'snapshot': snap, 'brief_sha256': brief_sha,
            'checker': checker, 'accounting': budget}
        write(root / 'request.json', request)
        return state, stopped, request

    def resume(self, root, request, upload):
        path = root / 'request.json'; path.write_text(json.dumps(request))
        names = ['editorial-method.md', 'voice-profile-奎叔.md', 'voice-lexicon-奎叔.md',
            'audience-and-tone.md', 'pre-write-transcript-review.md', 'app-card-rules.md',
            'app-writing-rules.md', 'delivery-contract.md']
        with patch.object(m, 'feed_reader', return_value=CycleTest().remote(names)):
            return m.resume_prepare(self.now, root / 'state', root / 'runs', self.key, path,
                hashlib.sha256(path.read_bytes()).hexdigest(), upload)

    def test_repaired_brief_reaches_existing_builder_and_same_intent_upload_once(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state, stopped, request = self.fixture(root)
            before = (state / (self.key + '.json')).read_bytes()
            calls = []
            def upload(ready):
                calls.append(ready)
                packet = json.loads(Path(json.loads(Path(ready['manifest']).read_bytes())['files'][-1]['local_path']).read_bytes())
                self.assertEqual((packet['episode'], packet['air_date']), ('ep71', '2026-11-11'))
                return {'status': 'DONE', 'episode': 'ep71', 'external_mutations': 2,
                    'model_attempts': [{'model': 'gpt-6.1-sol', 'status': 'DONE'}]}
            result = self.resume(root, request, upload)
            self.assertEqual(result['status'], 'DONE', result)
            self.assertEqual(len(calls), 1)
            self.assertEqual(Path(result['resume']['original_state']).read_bytes(), before)
            self.assertEqual(result['resume']['accounting']['used']['service_starts'], 2)
            self.assertEqual(result['resume']['charged']['prepare_resumes'], 1)
            self.assertEqual(result['resume']['charged']['models'], 3)
            self.assertTrue(result['resume']['started_at'])
            self.assertTrue(result['resume']['ended_at'])
            self.assertEqual(self.resume(root, request, upload)['status'], 'ALREADY_DONE')
            self.assertEqual(m.execute_slot(self.now, state, self.fail, self.fail)['status'], 'ALREADY_DONE')
            self.assertEqual(len(calls), 1)


    def update_binding(self, request, name, change):
        path = Path(request[name]['path'])
        value = json.loads(path.read_bytes())
        change(value)
        path.write_text(json.dumps(value))
        request[name]['sha256'] = hashlib.sha256(path.read_bytes()).hexdigest()

    def test_refusals_preserve_original_bytes_and_never_call_upload(self):
        cases = ['request_pin', 'state_pin', 'runtime_pin', 'different_episode', 'different_day',
            'before_slot', 'source_pin', 'missing_brief', 'checker_failure', 'checker_brief_pin',
            'checker_future', 'unknown_models', 'exhausted_models', 'exhausted_other_counter',
            'missing_source_authority', 'wrong_stage', 'unknown_upload', 'unknown_prior_usage',
            'wrong_stop_error', 'unclosed_stop', 'wrong_stop_run', 'already_resumed', 'source_wrong_date',
            'request_invalid_shape', 'accounting_invalid_shape']
        for case in cases:
            with self.subTest(case=case), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); state, stopped, request = self.fixture(root)
                now = self.now
                if case == 'state_pin': request['original_state_sha256'] = '0' * 64
                if case == 'runtime_pin': request['runtime_sha256'] = '0' * 64
                if case == 'different_episode': request['episode'] = 'ep72'
                if case == 'different_day': now += datetime.timedelta(days=1)
                if case == 'before_slot': now = now.replace(hour=15, minute=34)
                if case == 'source_pin': request['snapshot']['sha256'] = '0' * 64
                if case == 'missing_brief':
                    self.update_binding(request, 'snapshot', lambda s: s.update(files=[r for r in s['files'] if not r['path'].endswith('brief.research.json')]))
                if case == 'source_wrong_date':
                    self.update_binding(request, 'snapshot', lambda s: s['registry_entry'].update(air_date='2026-11-13'))
                if case.startswith('checker_'):
                    def change(c):
                        if case == 'checker_failure': c['exit_code'] = 1
                        if case == 'checker_brief_pin': c['brief_sha256'] = '0' * 64
                        if case == 'checker_future': c['checked_at'] = '2026-11-12T10:18:00Z'
                    self.update_binding(request, 'checker', change)
                if case in ('unknown_models', 'exhausted_models', 'exhausted_other_counter', 'missing_source_authority'):
                    def budget(a):
                        if case == 'unknown_models': a['used']['models'] = 'unknown'
                        if case == 'exhausted_models': a['limits']['models'] = 0
                        if case == 'exhausted_other_counter':
                            a['used']['source_commands'] = 8; a['limits']['source_commands'] = 8; a['reserve']['source_commands'] = 1
                        if case == 'missing_source_authority': a['authority']['path'] += '.missing'
                    self.update_binding(request, 'accounting', budget)
                if case in ('wrong_stage', 'unknown_upload', 'unknown_prior_usage', 'already_resumed'):
                    if case == 'wrong_stage': stopped['stage'] = 'method_preflight'
                    if case == 'unknown_upload': stopped.update(status='UPLOAD_INTENT_UNKNOWN', stage='upload', upload={})
                    if case == 'unknown_prior_usage': stopped['preparation']['pointer']['models'] = None
                    if case == 'already_resumed': stopped['resume'] = {'started_at': 'earlier'}
                    (state / (self.key + '.json')).write_text(json.dumps(stopped))
                    request['original_state_sha256'] = hashlib.sha256((state / (self.key + '.json')).read_bytes()).hexdigest()
                if case == 'wrong_stop_error':
                    path = Path(request['stop_log']['path']); path.write_text('ValueError: another failure')
                    request['stop_log']['sha256'] = hashlib.sha256(path.read_bytes()).hexdigest()
                if case == 'unclosed_stop': self.update_binding(request, 'stop_witness', lambda w: w.update(closedObserved=False))
                if case == 'wrong_stop_run': self.update_binding(request, 'stop_witness', lambda w: w.update(isolated_output='/another/run'))
                if case == 'accounting_invalid_shape':
                    self.update_binding(request, 'accounting', lambda a: a.update(used=[]))
                if case == 'request_invalid_shape': request = []
                path = root / 'request.json'; path.write_text(json.dumps(request))
                digest = '0' * 64 if case == 'request_pin' else hashlib.sha256(path.read_bytes()).hexdigest()
                before = (state / (self.key + '.json')).read_bytes()
                with patch.object(m, 'feed_reader', side_effect=AssertionError('must not contact Drive')):
                    result = m.resume_prepare(now, state, root / 'runs', self.key, path, digest, self.fail)
                self.assertEqual(result['mode'], 'PREPARE_RESUME_REJECTED', result)
                self.assertEqual((state / (self.key + '.json')).read_bytes(), before)
                self.assertEqual(json.loads(Path(result['audit']).read_bytes())['new_models'], 0)
                self.assertFalse((root / 'runs' / self.key / 'prepare-resume-1').exists())

    def test_unresolved_required_source_fails_actual_producer_and_consumes_claim(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state, _, request = self.fixture(root)
            self.update_binding(request, 'snapshot', lambda s: s.update(files=[r for r in s['files'] if r['path'] != 'ep71/news.md']))
            self.update_binding(request, 'checker', lambda c: c.update(snapshot_sha256=request['snapshot']['sha256']))
            result = self.resume(root, request, self.fail)
            self.assertEqual(result['status'], 'STOPPED')
            self.assertEqual(result['stage'], 'prepare')
            self.assertTrue(result['resume']['ended_at'])
            self.assertEqual(result['resume']['charged']['models'], 3)
            before = (state / (self.key + '.json')).read_bytes()
            self.assertEqual(self.resume(root, request, self.fail)['mode'], 'PREPARE_RESUME_REJECTED')
            self.assertEqual((state / (self.key + '.json')).read_bytes(), before)
            self.assertEqual(m.execute_slot(self.now, state, self.fail, self.fail)['status'], 'ALREADY_STOPPED')

    def test_insufficient_mutation_reservation_cannot_reach_uploader(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); _, _, request = self.fixture(root)
            self.update_binding(request, 'accounting', lambda a: a['reserve'].update(external_mutations=0))
            result = self.resume(root, request, self.fail)
            self.assertEqual(result['status'], 'STOPPED')
            self.assertIn('RESUME_MUTATION_BUDGET_EXHAUSTED', result['reason'])
            self.assertEqual(result['resume']['charged']['service_starts'], 2)

    def test_crash_after_persistent_intent_cannot_be_retried(self):
        for seam in ('prepare', 'upload'):
            with self.subTest(seam=seam), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); state, _, request = self.fixture(root)
                def crash(*args, **kwargs): raise SystemExit('simulated process exit')
                real_run = m.subprocess.run
                def runner(command, **kwargs):
                    if any(str(part).endswith('/prepare-drive-session.mjs') for part in command): crash()
                    return real_run(command, **kwargs)
                with self.assertRaises(SystemExit):
                    if seam == 'prepare':
                        with patch.object(m.subprocess, 'run', side_effect=runner): self.resume(root, request, self.fail)
                    else: self.resume(root, request, crash)
                before = (state / (self.key + '.json')).read_bytes()
                saved = json.loads(before)
                self.assertEqual(saved['status'], 'PREPARE_RESUME_INTENT_UNKNOWN' if seam == 'prepare' else 'UPLOAD_INTENT_UNKNOWN')
                self.assertIsNone(saved['resume']['ended_at'])
                self.assertEqual(self.resume(root, request, self.fail)['mode'], 'PREPARE_RESUME_REJECTED')
                self.assertEqual((state / (self.key + '.json')).read_bytes(), before)

    def test_real_process_locks_exclude_same_key_and_other_writer(self):
        for name in (self.key + '.lock', 'drive-writer.lock'):
            with self.subTest(lock=name), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); state, _, request = self.fixture(root)
                command = [sys.executable, '-c',
                    'import fcntl,sys; f=open(sys.argv[1],"a+b"); fcntl.flock(f,fcntl.LOCK_EX); print("locked",flush=True); sys.stdin.read()', str(state / name)]
                child = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
                try:
                    self.assertEqual(child.stdout.readline().strip(), 'locked')
                    before = (state / (self.key + '.json')).read_bytes()
                    self.assertEqual(self.resume(root, request, self.fail)['status'], 'BUSY')
                    self.assertEqual(m.execute_slot(self.now, state, self.fail, self.fail)['status'], 'BUSY')
                    self.assertEqual((state / (self.key + '.json')).read_bytes(), before)
                finally:
                    child.communicate('', timeout=10)

    def test_claim_reserves_all_source_counters_without_resetting_history(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); _, _, request = self.fixture(root)
            def budget(a):
                a['used'].update(models=1, source_commands=9, prepare_resumes=2)
                a['limits'].update(models=2, source_commands=12, prepare_resumes=3)
                a['reserve'].update(models=1, source_commands=2)
            self.update_binding(request, 'accounting', budget)
            observed = []
            def upload(ready):
                observed.append(ready['resume_max_model_attempts'])
                return {'status': 'STOPPED', 'reason': 'fixture capacity', 'model_attempts': [{}], 'external_mutations': 0}
            result = self.resume(root, request, upload)
            self.assertEqual(observed, [1])
            self.assertEqual(result['resume']['charged'], {'service_starts': 2, 'prepare_resumes': 3,
                'models': 2, 'external_mutations': 100, 'source_commands': 11})
            self.assertEqual(result['resume']['observed_model_attempts'], 1)
            self.assertEqual(result['resume']['observed_external_mutations'], 0)

    def test_budget_caps_capacity_model_fallback(self):
        calls = []
        result = m.attempt_models({'episode': 'ep71'}, lambda model, ready: calls.append(model) or
            {'status': 'CAPACITY', 'pre_execution': True, 'external_mutations': 0}, max_attempts=1)
        self.assertEqual(result['status'], 'STOPPED')
        self.assertEqual(calls, ['gpt-6.1-sol'])

    def test_readback_and_replay_modes_cannot_combine_with_prepare_resume(self):
        common = ['--state-root', '/fixture/state', '--run-root', '/fixture/runs',
            '--resume-prepare-key', self.key, '--resume-prepare-request', '/fixture/request.json',
            '--resume-prepare-request-sha256', '0' * 64]
        for extra in (['--verify-only'], ['--recover-key', self.key], ['--replay-manifest', '/fixture/m.json'],
                      ['--expected-episode', 'ep71'], ['--method-update-manifest', '/fixture/m.json']):
            with self.subTest(extra=extra), contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as error:
                m.main(common + extra)
            self.assertEqual(error.exception.code, 2)

    def test_friday_fallback_cannot_reset_a_consumed_resume(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / '2026-11-13-fri-1.json').write_text(json.dumps({'date': '2026-11-13', 'slot': 'fri',
                'feed_number': 1, 'status': 'STOPPED', 'stage': 'prepare', 'resume': {'charged': {'models': 3}}}))
            with self.assertRaisesRegex(ValueError, 'FIRST_FEED_RESUME_REQUIRES_READBACK'):
                m.first_feed(root, '2026-11-13')


    def test_unsafe_new_run_parent_is_rejected_before_claim(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state, _, request = self.fixture(root)
            runs = root / 'new-runs'; runs.mkdir()
            outside = root / 'outside'; outside.mkdir()
            (runs / self.key).symlink_to(outside, target_is_directory=True)
            path = root / 'request.json'
            result = m.resume_prepare(self.now, state, runs, self.key, path,
                hashlib.sha256(path.read_bytes()).hexdigest(), self.fail)
            self.assertEqual(result['reason'], 'RESUME_RUN_PATH_UNSAFE')
            self.assertFalse((state / (self.key + '.before-prepare-resume.json')).exists())
            self.assertEqual(list(outside.iterdir()), [])

    def test_cli_uses_existing_builder_then_only_the_drive_api_uploader(self):
        """JP-23: no model launcher; the uploader subprocess is faked (never real Drive)."""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); _, _, request = self.fixture(root)
            self.update_binding(request, 'accounting', lambda a: a['reserve'].update(models=1))
            path = root / 'request.json'; path.write_text(json.dumps(request))
            fixed_now = self.now
            class Clock(datetime.datetime):
                @classmethod
                def now(cls, tz=None): return fixed_now.astimezone(tz or m.TAIPEI)
            real_run = m.subprocess.run
            calls = []
            def runner(command, **kwargs):
                calls.append(command)
                if str(command[2] if len(command) > 2 else '').endswith('drive_api_uploader.py'):
                    receipt = Path(command[command.index('--receipt') + 1])
                    receipt.write_text(json.dumps({'status': 'STOPPED', 'write_state': 'NOT_WRITTEN',
                        'error': 'CREDENTIALS_UNREADABLE', 'error_detail': '', 'files': [], 'created': [],
                        'unknown_write': None, 'folders': []}))
                    return subprocess.CompletedProcess(command, 2, stdout='', stderr='')
                self.assertNotEqual(command[0], 'bash')
                return real_run(command, **kwargs)
            names = ['editorial-method.md', 'voice-profile-奎叔.md', 'voice-lexicon-奎叔.md',
                'audience-and-tone.md', 'pre-write-transcript-review.md', 'app-card-rules.md',
                'app-writing-rules.md', 'delivery-contract.md']
            output = io.StringIO()
            with patch.object(m, 'require_development_host') as host, patch.object(m.datetime, 'datetime', Clock), \
                    patch.object(m.subprocess, 'run', side_effect=runner), \
                    patch.object(m, 'feed_reader', return_value=CycleTest().remote(names)), contextlib.redirect_stdout(output):
                code = m.main(['--state-root', str(root / 'state'), '--run-root', str(root / 'runs'),
                    '--resume-prepare-key', self.key, '--resume-prepare-request', str(path),
                    '--resume-prepare-request-sha256', hashlib.sha256(path.read_bytes()).hexdigest()])
            self.assertEqual(code, 3)
            host.assert_called_once()
            result = json.loads(output.getvalue())
            self.assertEqual((result['status'], result['upload']['reason']), ('RETRYABLE', 'DRIVE_API_NOT_WRITTEN'))
            self.assertEqual(result['resume']['observed_model_attempts'], 0)
            uploads = [c for c in calls if len(c) > 2 and str(c[2]).endswith('drive_api_uploader.py')]
            self.assertEqual(len(uploads), 1)
            self.assertEqual(uploads[0][:4], [sys.executable, '-I', str(m.UPLOADER), 'upload'])
            self.assertNotIn('--credentials', uploads[0])
            self.assertFalse(any(c[0] == 'bash' for c in calls))
            self.assertTrue(any(any(str(p).endswith('/prepare-drive-session.mjs') for p in c) for c in calls))
            self.assertFalse(any(any('wait-drive-session.py' in str(p) or 'read-drive-formal-inputs.mjs' in str(p) for p in c) for c in calls))

    def test_friday_second_or_legacy_intent_prevents_reviving_first_slot(self):
        for sibling in ('2026-11-13-fri-2.json', '2026-11-13-fri.json'):
            with self.subTest(sibling=sibling), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); state = root / 'state'; state.mkdir()
                key = '2026-11-13-fri-1'
                stopped = b'{"status":"STOPPED","stage":"prepare"}'
                (state / (key + '.json')).write_bytes(stopped)
                (state / sibling).write_text('{"status":"UPLOAD_INTENT_UNKNOWN"}')
                result = m.resume_prepare(self.now, state, root / 'runs', key,
                    root / 'not-read.json', '0' * 64, self.fail)
                self.assertEqual(result['reason'], 'RESUME_FRIDAY_SIBLING_INTENT_REQUIRES_READBACK')
                self.assertEqual((state / (key + '.json')).read_bytes(), stopped)

    def test_observed_over_budget_result_is_retained_and_never_marked_done(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); _, _, request = self.fixture(root)
            result = self.resume(root, request, lambda _: {'status': 'DONE', 'episode': 'ep71',
                'external_mutations': 101, 'model_attempts': [{}, {}, {}, {}]})
            self.assertEqual(result['status'], 'STOPPED')
            self.assertEqual(result['upload']['reason'], 'RESUME_OBSERVED_BUDGET_EXCEEDED')
            self.assertEqual(result['resume']['charged']['external_mutations'], 101)
            self.assertEqual(result['resume']['charged']['models'], 4)


    def friday_fixture(self, root):
        state, stopped, request = self.fixture(root)
        key = '2026-11-13-fri-1'
        stopped.update(date='2026-11-13', slot='fri', feed_number=1)
        stopped['preparation']['pointer'].update(air_date='2026-11-13', slot='fri')
        state_file = state / (key + '.json'); state_file.write_text(json.dumps(stopped))
        request.update(key=key, original_state_sha256=hashlib.sha256(state_file.read_bytes()).hexdigest())
        snapshot = json.loads(Path(request['snapshot']['path']).read_bytes())
        raw_files = {r['path']: m.base64.b64decode(r['base64']) for r in snapshot['files']}
        registry = json.loads(raw_files['episode-registry.json'])
        registry['episodes']['ep71'].update(air_date='2026-11-13', slot_type='fri')
        registry['episodes']['ep69'] = {'episode': 69, 'air_date': '2026-11-06', 'slot_type': 'fri', 'status': 'published'}
        raw_files['episode-registry.json'] = json.dumps(registry).encode()
        brief = json.loads(raw_files['ep71/cowork/brief.research.json'])
        brief.update(air_date='2026-11-13', slot_type='fri', data_as_of='2026-11-13')
        raw_files['ep71/cowork/brief.research.json'] = json.dumps(brief).encode()
        for name in ('event-forward-register.json', 'published-calls.json', 'frozen-calls.json', 'forecast-contracts.json'):
            raw_files['ep69/' + name] = b'{"episode":"ep69"}'
        snapshot.update(registry_entry=registry['episodes']['ep71'], at_utc='2026-11-13T10:17:00Z',
            files=[{'path': name, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(),
                'base64': m.base64.b64encode(raw).decode()} for name, raw in raw_files.items()])
        path = Path(request['snapshot']['path']); path.write_text(json.dumps(snapshot))
        request['snapshot']['sha256'] = hashlib.sha256(path.read_bytes()).hexdigest()
        request['brief_sha256'] = hashlib.sha256(raw_files['ep71/cowork/brief.research.json']).hexdigest()
        self.update_binding(request, 'checker', lambda c: c.update(air_date='2026-11-13',
            checked_at='2026-11-13T10:18:00Z', brief_sha256=request['brief_sha256'], snapshot_sha256=request['snapshot']['sha256']))
        def budget(a):
            a.update(key=key, original_state_sha256=request['original_state_sha256'])
            a['limits']['models'] = 1; a['reserve']['models'] = 1
        self.update_binding(request, 'accounting', budget)
        path = root / 'request.json'; path.write_text(json.dumps(request))
        return state, key, request, path

    def test_crash_after_sidecars_before_state_blocks_friday_fallback_and_retains_charge(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state, key, request, path = self.friday_fixture(root)
            state_file = state / (key + '.json'); before = state_file.read_bytes()
            real_save = m.save_intent
            def crash_before_state(target, value):
                if target == state_file and value['status'] == 'PREPARE_RESUME_INTENT_UNKNOWN':
                    raise SystemExit('crash after durable claim before initial state')
                return real_save(target, value)
            with patch.object(m, 'save_intent', side_effect=crash_before_state), self.assertRaises(SystemExit):
                m.resume_prepare(datetime.datetime(2026, 11, 13, 18, 20, tzinfo=m.TAIPEI), state,
                    root / 'runs', key, path, hashlib.sha256(path.read_bytes()).hexdigest(), self.fail)
            self.assertEqual(state_file.read_bytes(), before)
            calls = []
            result = m.execute_slot(datetime.datetime(2026, 11, 13, 18, 45, tzinfo=m.TAIPEI), state,
                lambda *a, **kw: calls.append('prepare') or {'status': 'STOPPED'},
                lambda *a: calls.append('upload'))
            self.assertEqual(calls, [], result)
            self.assertIn('FIRST_FEED_RESUME_REQUIRES_READBACK', result['reason'])
            claim = json.loads((state / (key + '.prepare-resume-claim.json')).read_bytes())
            self.assertEqual(claim['accounting']['reserve']['models'], 1)
            self.assertEqual(claim['charged']['models'], 1)

    def test_orphan_or_legacy_resume_sidecars_block_friday_fallback_even_without_state(self):
        for suffix in ('.prepare-resume-claim.json', '.before-prepare-resume.json', '.prepare-resume-request.json'):
            for has_state in (False, True):
                with self.subTest(suffix=suffix, has_state=has_state), tempfile.TemporaryDirectory() as tmp:
                    root = Path(tmp); key = '2026-11-13-fri-1'
                    if has_state:
                        (root / (key + '.json')).write_text(json.dumps({'date': '2026-11-13', 'slot': 'fri',
                            'feed_number': 1, 'status': 'STOPPED', 'stage': 'prepare'}))
                    (root / (key + suffix)).write_text('{"charged":{"models":1}}')
                    calls = []
                    result = m.execute_slot(datetime.datetime(2026, 11, 13, 18, 45, tzinfo=m.TAIPEI), root,
                        lambda *a, **kw: calls.append('prepare') or {'status': 'STOPPED'},
                        lambda *a: calls.append('upload'))
                    self.assertEqual(calls, [], result)
                    self.assertIn('FIRST_FEED_RESUME_REQUIRES_READBACK', result['reason'])


    def test_atomic_claim_survives_crash_before_any_archive_or_state_update(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state, key, request, path = self.friday_fixture(root)
            original = (state / (key + '.json')).read_bytes()
            real_claim = m.create_prepare_claim
            def crash_after_claim(target, value):
                real_claim(target, value)
                raise SystemExit('crash immediately after durable atomic reservation')
            with patch.object(m, 'create_prepare_claim', side_effect=crash_after_claim), self.assertRaises(SystemExit):
                m.resume_prepare(datetime.datetime(2026, 11, 13, 18, 20, tzinfo=m.TAIPEI), state,
                    root / 'runs', key, path, hashlib.sha256(path.read_bytes()).hexdigest(), self.fail)
            self.assertEqual((state / (key + '.json')).read_bytes(), original)
            self.assertFalse((state / (key + '.before-prepare-resume.json')).exists())
            claim = state / (key + '.prepare-resume-claim.json')
            body = json.loads(claim.read_bytes())
            self.assertEqual(body['charged']['models'], 1)
            self.assertEqual(body['accounting']['used']['service_starts'], 2)
            self.assertEqual(body['admission']['original_state_sha256'], request['original_state_sha256'])
            with self.assertRaisesRegex(ValueError, 'FIRST_FEED_RESUME_REQUIRES_READBACK'):
                m.first_feed(state, '2026-11-13')
            before = claim.read_bytes()
            with self.assertRaises(FileExistsError): m.create_prepare_claim(claim, {'charged': {'models': 0}})
            self.assertEqual(claim.read_bytes(), before)
            again = m.resume_prepare(datetime.datetime(2026, 11, 13, 18, 20, tzinfo=m.TAIPEI), state,
                root / 'runs', key, path, hashlib.sha256(path.read_bytes()).hexdigest(), self.fail)
            self.assertEqual(again['reason'], 'RESUME_ALREADY_CLAIMED_REQUIRES_READBACK')

    def test_verified_done_with_resume_claim_still_allows_existing_friday_supplement(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); manifest = root / 'final-upload-manifest.json'
            manifest.write_text('{"feed_number":1}')
            ready = {'episode': 'ep71'}; delivered = {'final_manifest_path': str(manifest)}
            (root / '2026-11-13-fri-1.json').write_text(json.dumps({'date': '2026-11-13', 'slot': 'fri',
                'feed_number': 1, 'status': 'DONE', 'resume': {'charged': {'models': 1}},
                'preparation': ready, 'upload': delivered}))
            (root / '2026-11-13-fri-1.prepare-resume-claim.json').write_text('{"charged":{"models":1}}')
            with patch.object(m, 'verify_upload_receipt', return_value=delivered) as verifier:
                self.assertEqual(m.first_feed(root, '2026-11-13'), ('ep71', str(manifest)))
            verifier.assert_called_once_with(ready, delivered)


    # JP-40: only the resume snapshot's limit moves (400 -> 480 MiB) and only it stops with
    # SOURCE_CAPACITY_EXCEEDED and the MiB; every other resume evidence keeps pinned_bytes().
    def test_resume_snapshot_limit_is_480_mib_and_other_evidence_keeps_its_4_mib_pin(self):
        import inspect
        self.assertEqual(m.RESUME_SNAPSHOT_LIMIT, 480 * 1024 * 1024)
        self.assertEqual(inspect.signature(m.pinned_bytes).parameters['limit'].default, 4 * 1024 * 1024)
        source = inspect.getsource(m)
        self.assertEqual(source.count('pinned_snapshot(request['), 2)
        self.assertNotIn('400 * 1024 * 1024', source)

    def test_resume_snapshot_minus_one_equal_pass_plus_one_stops_with_mib(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'snapshot.json'
            # Sparse file at the real limit + 1: refused before any hashing, with the actual MiB.
            with path.open('wb') as output: output.truncate(m.RESUME_SNAPSHOT_LIMIT + 1)
            with self.assertRaisesRegex(ValueError, r'^SOURCE_CAPACITY_EXCEEDED: resume snapshot \(480\.1/480\.0 MiB\)$'):
                m.pinned_snapshot({'path': str(path), 'sha256': '0' * 64})
            raw = b's' * 4096; path.write_bytes(raw)
            binding = {'path': str(path), 'sha256': hashlib.sha256(raw).hexdigest()}
            for limit in (len(raw) + 1, len(raw)):
                with patch.object(m, 'RESUME_SNAPSHOT_LIMIT', limit):
                    self.assertEqual(m.pinned_snapshot(binding), raw)
            with patch.object(m, 'RESUME_SNAPSHOT_LIMIT', len(raw) - 1), \
                    self.assertRaisesRegex(ValueError, r'^SOURCE_CAPACITY_EXCEEDED: resume snapshot \(0\.1/0\.0 MiB\)$'):
                m.pinned_snapshot(binding)
            # Within the limit a SHA mismatch or an unsafe path keeps its original code.
            with self.assertRaisesRegex(ValueError, '^RESUME_EVIDENCE_PIN_MISMATCH$'):
                m.pinned_snapshot({**binding, 'sha256': '0' * 64})
            (Path(tmp) / 'link.json').symlink_to(path)
            with self.assertRaisesRegex(ValueError, '^RESUME_EVIDENCE_PATH_UNSAFE$'):
                m.pinned_snapshot({**binding, 'path': str(Path(tmp) / 'link.json')})

    def test_resume_rejections_snapshot_capacity_named_other_evidence_unchanged(self):
        for case in ('snapshot_over', 'checker_over', 'witness_over', 'snapshot_sha'):
            with self.subTest(case=case), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); state, _, request = self.fixture(root)
                limit = m.RESUME_SNAPSHOT_LIMIT
                if case == 'snapshot_over': limit = Path(request['snapshot']['path']).stat().st_size - 1
                if case == 'checker_over': self.update_binding(request, 'checker', lambda c: c.update(pad='x' * (4 * 1024 * 1024)))
                if case == 'witness_over': self.update_binding(request, 'stop_witness', lambda w: w.update(pad='x' * (4 * 1024 * 1024)))
                if case == 'snapshot_sha': request['snapshot']['sha256'] = '0' * 64
                before = (state / (self.key + '.json')).read_bytes()
                with patch.object(m, 'RESUME_SNAPSHOT_LIMIT', limit):
                    result = self.resume(root, request, self.fail)
                self.assertEqual(result['mode'], 'PREPARE_RESUME_REJECTED', result)
                if case == 'snapshot_over':
                    self.assertRegex(result['reason'], r'^SOURCE_CAPACITY_EXCEEDED: resume snapshot \([0-9]+\.[0-9]/[0-9]+\.[0-9] MiB\)$')
                else:
                    self.assertEqual(result['reason'], 'RESUME_EVIDENCE_PIN_MISMATCH')
                self.assertEqual((state / (self.key + '.json')).read_bytes(), before)


class MacStateIsolation(unittest.TestCase):
    def test_state_and_run_roots_inside_a_formal_clone_stop_before_any_write(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve(); clone = base/'runtime/jcv-podcast'; clone.mkdir(parents=True)
            home = base/'home'
            for state, run in ((clone/'state', base/'runs'), (base/'state', clone/'podcast/runs'),
                               (home/'app/jcv-podcast/podcast/state', base/'runs')):
                out = io.StringIO()
                with self.subTest(str(state)), patch.object(m.platform, 'system', lambda: 'Darwin'), \
                        patch.object(m.formal_reader, 'MAC_FORMAL_CLONE', clone), \
                        patch.object(m.formal_reader.pwd, 'getpwuid', lambda uid: type('P', (), {'pw_dir': str(home)})()), \
                        patch.object(m.feed_status, 'FeedStatus', side_effect=AssertionError('no FeedStatus write')), \
                        contextlib.redirect_stdout(out):
                    self.assertEqual(m.main(['--state-root', str(state), '--run-root', str(run)]), 3)
                self.assertEqual(json.loads(out.getvalue())['reason'], 'FORMAL_OUTPUT_INSIDE_RUNTIME')
            self.assertEqual(sorted(p.name for p in clone.iterdir()), [])


class NumbersFirstSupplementFlow(unittest.TestCase):
    """JP-82: same-process supplement, noop receipt, crash/rerun safety, Friday 18:40 deduction & section 4."""
    wed_date = '2026-11-04'
    fri_date = '2026-11-06'

    def _pack_fixture(self, root, *, episode='ep69', date='2026-11-04', slot='wed', feed_number=1,
                      core_ready=False, supplement=False, previous_manifest=None, extra_files=None):
        run = root / ('supp' if supplement else f'pack-{feed_number}')
        run.mkdir(parents=True, exist_ok=True)
        files = []
        for rel, content in (extra_files or {}).items():
            raw = content if isinstance(content, bytes) else json.dumps(content).encode()
            p = run / Path(rel).name
            p.write_bytes(raw)
            files.append({
                'local_path': str(p), 'folder_id': m.INBOX_FOLDER, 'file_name': p.name,
                'mime_type': 'application/json', 'bytes': len(raw),
                'sha256': hashlib.sha256(raw).hexdigest(), 'source': rel,
                'operation': 'upload_or_reuse_exact', 'file_id': None, 'publish_last': False,
            })
        note_name = f"START-HERE-{episode.upper()}{'-supplement' if supplement else '-feed-2' if feed_number == 2 else ''}.md"
        note_raw = f"# {episode.upper()} note\n週評缺件：offline\n".encode()
        note_path = run / 'START-HERE-final.md'
        note_path.write_bytes(note_raw)
        files.append({
            'local_path': str(note_path), 'folder_id': m.INBOX_FOLDER, 'file_name': note_name,
            'mime_type': 'text/markdown', 'bytes': len(note_raw),
            'sha256': hashlib.sha256(note_raw).hexdigest(), 'source': 'generated routing note',
            'operation': 'upload_or_reuse_exact' if (supplement or feed_number == 2) else 'update_or_create_unique',
            'file_id': None, 'publish_last': False,
        })
        pkt_obj = {'episode': episode, 'air_date': date, 'slot': slot, 'data_as_of': date, 'phase': 'writing'}
        if slot == 'fri':
            pkt_obj['feed_number'] = 1 if supplement else feed_number
        pkt_raw = (json.dumps(pkt_obj) + '\n').encode()
        pkt_path = run / 'session-packet.json'
        pkt_path.write_bytes(pkt_raw)
        pkt_sha = hashlib.sha256(pkt_raw).hexdigest()
        files.append({
            'local_path': str(pkt_path), 'folder_id': m.INBOX_FOLDER, 'file_name': 'session-packet.json',
            'mime_type': 'application/json', 'bytes': len(pkt_raw), 'sha256': pkt_sha,
            'source': 'registry + verified source period', 'operation': 'update',
            'file_id': m.PACKET_ID, 'publish_last': True,
        })
        manifest = {
            'schema': 'drive-agent-upload/v1', 'episode': episode,
            'feed_number': 'supplement' if supplement else feed_number,
            'dryrun': False, 'ready': True, 'status': 'READY' if core_ready else 'READY_PARTIAL',
            'core_ready': core_ready, 'gaps': [] if core_ready else ['missing brief'],
            'method_candidates': [], 'method_gaps': [], 'files': files,
        }
        if previous_manifest:
            prev_pkt_sha = json.loads(Path(previous_manifest).read_bytes())['files'][-1]['sha256']
            manifest['previous_feed_packet_sha256'] = prev_pkt_sha
        final_path = run / 'final-upload-manifest.json'
        final_raw = json.dumps(manifest).encode()
        final_path.write_bytes(final_raw)
        final_sha = hashlib.sha256(final_raw).hexdigest()
        src_path = run / 'upload-manifest.json'
        src_path.write_bytes(final_raw)
        ready = {
            'status': manifest['status'], 'episode': episode,
            'feed_number': manifest['feed_number'], 'core_ready': core_ready,
            'manifest': str(src_path), 'manifest_sha256': final_sha, 'run': str(run), 'gaps': manifest['gaps'],
        }
        delivered = {
            'status': 'DONE', 'episode': episode, 'source_manifest_sha256': final_sha,
            'final_manifest_path': str(final_path), 'final_manifest_sha256': final_sha,
            'packet_id': m.PACKET_ID, 'packet_raw_sha256': pkt_sha,
            'verified_files': [
                {'local_path': r['local_path'], 'drive_id': m.PACKET_ID if r['publish_last'] else f'id-{feed_number}-{int(supplement)}-{i}',
                 'bytes': r['bytes'], 'sha256': r['sha256'], 'readback_sha256': r['sha256']}
                for i, r in enumerate(files)
            ],
            'verified_methods': [], 'external_mutations': 1,
        }
        return ready, delivered, final_path

    def test_jp82_first_pack_needs_supplement_matrix(self):
        self.assertTrue(m.first_pack_needs_supplement({'status': 'DONE', 'slot': 'wed', 'preparation': {'core_ready': False}}))
        self.assertTrue(m.first_pack_needs_supplement({'status': 'ALREADY_DONE', 'slot': 'fri', 'feed_number': 1, 'previous': {'status': 'DONE', 'slot': 'fri', 'feed_number': 1, 'preparation': {'core_ready': False}}}))
        self.assertFalse(m.first_pack_needs_supplement({'status': 'DONE', 'slot': 'wed', 'preparation': {'core_ready': True}}))
        self.assertFalse(m.first_pack_needs_supplement({'status': 'DONE', 'slot': 'fri', 'feed_number': 2, 'preparation': {'core_ready': False}}))
        self.assertFalse(m.first_pack_needs_supplement({'status': 'DONE', 'slot': 'fri', 'feed_number': 1, 'fallback_first': True, 'preparation': {'core_ready': False}}))
        self.assertFalse(m.first_pack_needs_supplement({'status': 'STOPPED', 'slot': 'wed', 'preparation': {'core_ready': False}}))
        self.assertFalse(m.first_pack_needs_supplement({'status': 'RETRYABLE', 'slot': 'wed', 'preparation': {'core_ready': False}}))

    def test_jp82_main_core_ready_pack1_does_not_run_supplement(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; runs = root / 'runs'
            ready1, deliv1, _ = self._pack_fixture(root, core_ready=True)
            class Clock(datetime.datetime):
                @classmethod
                def now(cls, tz=None): return cls(2026, 11, 4, 8, 5, tzinfo=datetime.timezone.utc).astimezone(tz)
            wait_calls = []
            def runner(command, **kwargs):
                wait_calls.append(command)
                return subprocess.CompletedProcess(command, 0, json.dumps(ready1), '')
            with patch.object(m.datetime, 'datetime', Clock), patch.object(m.platform, 'system', return_value='Darwin'), \
                    patch.object(m, 'require_development_host'), patch.object(m.subprocess, 'run', side_effect=runner), \
                    patch.object(m, 'preflight_upload', side_effect=lambda r: r), \
                    patch.object(m, 'api_upload', return_value=deliv1), \
                    patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d), \
                    patch.object(m, 'after_feed', return_value=None) as after:
                buf = io.StringIO()
                with contextlib.redirect_stdout(buf):
                    code = m.main(['--state-root', str(state), '--run-root', str(runs)])
            self.assertEqual(code, 0)
            self.assertEqual(len(wait_calls), 1)
            self.assertFalse((state / '2026-11-04-wed-supplement.json').exists())
            self.assertFalse((state / 'noops/2026-11-04-wed-supplement.json').exists())
            after.assert_called_once()

    def test_jp82_main_runs_supplement_done_noop_and_unknown_with_after_feed_once(self):
        for case in ('done', 'noop', 'unknown', 'exc'):
            with self.subTest(case=case), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); state = root / 'state'; runs = root / 'runs'
                ready1, deliv1, p1_final = self._pack_fixture(root, core_ready=False, extra_files={'ep69/sector-board.json': {'ok': 1}})
                ready_s, deliv_s, _ = self._pack_fixture(root, core_ready=True, supplement=True, previous_manifest=p1_final,
                                                         extra_files={'ep69/new.json': {'ok': 2}})
                class Clock(datetime.datetime):
                    @classmethod
                    def now(cls, tz=None): return cls(2026, 11, 4, 8, 5, tzinfo=datetime.timezone.utc).astimezone(tz)
                wait_calls = []
                def runner(command, **kwargs):
                    wait_calls.append(command)
                    if '--supplement' in command:
                        if case == 'noop':
                            return subprocess.CompletedProcess(command, 0, json.dumps({
                                'status': 'NO_NEW_FILES', 'episode': 'ep69', 'feed_number': 'supplement',
                                'reason': 'NO_NEW_FILES', 'external_mutations': 0}), '')
                        if case == 'exc':
                            raise RuntimeError('synthetic-supp-crash')
                        return subprocess.CompletedProcess(command, 0, json.dumps(ready_s), '')
                    return subprocess.CompletedProcess(command, 0, json.dumps(ready1), '')
                uploads = []
                def fake_upload(ready):
                    uploads.append(ready['feed_number'])
                    if ready['feed_number'] == 'supplement':
                        if case == 'unknown':
                            return {'status': 'STOPPED', 'episode': 'ep69', 'reason': 'DRIVE_API_RESULT_UNKNOWN_READBACK_REQUIRED', 'write_state': 'UNKNOWN'}
                        return deliv_s
                    return deliv1
                with patch.object(m.datetime, 'datetime', Clock), patch.object(m.platform, 'system', return_value='Darwin'), \
                        patch.object(m, 'require_development_host'), patch.object(m.subprocess, 'run', side_effect=runner), \
                        patch.object(m, 'preflight_upload', side_effect=lambda r: r), \
                        patch.object(m, 'api_upload', side_effect=fake_upload), \
                        patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d), \
                        patch.object(m, 'publish_failure_notice', return_value=None) as notice, \
                        patch.object(m, 'record_stop_alert') as alert, \
                        patch.object(m, 'after_feed', return_value=None) as after:
                    buf = io.StringIO()
                    with contextlib.redirect_stdout(buf):
                        code = m.main(['--state-root', str(state), '--run-root', str(runs)])
                self.assertEqual(json.loads((state / '2026-11-04-wed.json').read_text())['status'], 'DONE')
                after.assert_called_once()
                self.assertEqual(after.call_args.args[0]['status'], 'DONE')
                if case == 'done':
                    self.assertEqual(code, 0)
                    self.assertEqual(json.loads((state / '2026-11-04-wed-supplement.json').read_text())['feed_number'], 'supplement')
                    notice.assert_not_called()
                    self.assertEqual([c for c in alert.call_args_list if c.args[0].get('feed_number') == 'supplement'], [])
                elif case == 'noop':
                    self.assertEqual(code, 0)
                    self.assertFalse((state / '2026-11-04-wed-supplement.json').exists())
                    self.assertTrue((state / 'noops/2026-11-04-wed-supplement.json').is_file())
                    notice.assert_not_called()
                    self.assertEqual([c for c in alert.call_args_list if c.args[0].get('feed_number') == 'supplement'], [])
                    # Rerun leaves noop receipt untouched and sends nothing again.
                    noop_before = (state / 'noops/2026-11-04-wed-supplement.json').read_bytes()
                    with patch.object(m.datetime, 'datetime', Clock), patch.object(m.platform, 'system', return_value='Darwin'), \
                            patch.object(m, 'require_development_host'), patch.object(m.subprocess, 'run', side_effect=runner), \
                            patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d), \
                            patch.object(m, 'after_feed', return_value=None):
                        with contextlib.redirect_stdout(io.StringIO()):
                            self.assertEqual(m.main(['--state-root', str(state), '--run-root', str(runs)]), 0)
                    self.assertEqual((state / 'noops/2026-11-04-wed-supplement.json').read_bytes(), noop_before)
                elif case == 'unknown':
                    self.assertEqual(code, 3)
                    self.assertEqual(json.loads((state / '2026-11-04-wed-supplement.json').read_text())['status'], 'STOPPED')
                    notice.assert_called_once_with(state, '2026-11-04-wed-supplement')
                    supp_alerts = [c for c in alert.call_args_list if c.args[0].get('feed_number') == 'supplement']
                    self.assertEqual(len(supp_alerts), 1)
                    # Rerun never resends pack 1 or supplement.
                    uploads_before = list(uploads)
                    with patch.object(m.datetime, 'datetime', Clock), patch.object(m.platform, 'system', return_value='Darwin'), \
                            patch.object(m, 'require_development_host'), \
                            patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d), \
                            patch.object(m, 'publish_failure_notice', return_value=None), \
                            patch.object(m, 'record_stop_alert'), \
                            patch.object(m, 'after_feed', return_value=None):
                        out2 = io.StringIO()
                        with contextlib.redirect_stdout(out2):
                            self.assertEqual(m.main(['--state-root', str(state), '--run-root', str(runs)]), 3)
                    self.assertEqual(uploads, uploads_before)
                    res2 = json.loads(out2.getvalue())
                    self.assertEqual((res2['status'], res2['supplement']['status']), ('ALREADY_DONE', 'ALREADY_STOPPED'))
                elif case == 'exc':
                    self.assertEqual(code, 3)
                    supp_alerts = [c for c in alert.call_args_list if c.args[0].get('feed_number') == 'supplement']
                    self.assertEqual(len(supp_alerts), 1)

    def test_jp82_friday_prior_deliveries_deducts_done_supplement_and_skips_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; state.mkdir()
            _, deliv1, p1_final = self._pack_fixture(
                root, episode='ep70', date=self.fri_date, slot='fri', feed_number=1, core_ready=False,
                extra_files={'data/industry-map-series-state.json': {'v': 1}, 'ep70/pack1.json': {'a': 1}})
            p1_before = p1_final.read_bytes()
            ready_s, deliv_s, _ = self._pack_fixture(
                root, episode='ep70', date=self.fri_date, slot='fri', supplement=True, previous_manifest=p1_final,
                core_ready=True, extra_files={'data/industry-map-series-state.json': {'v': 2}, 'ep70/supp-only.json': {'b': 2}})
            supp_state = state / f'{self.fri_date}-fri-supplement.json'
            supp_state.write_text(json.dumps({
                'status': 'DONE', 'date': self.fri_date, 'slot': 'fri', 'feed_number': 'supplement',
                'preparation': ready_s, 'upload': deliv_s,
            }))
            out_path = root / 'prior-deliveries.json'
            with patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d):
                derived = Path(m.build_prior_deliveries(state, self.fri_date, 'ep70', str(p1_final), out_path, mac_local=False))
            self.assertEqual(p1_final.read_bytes(), p1_before)
            merged = json.loads(derived.read_text())
            self.assertEqual(merged['files'][-1]['publish_last'], True)
            self.assertEqual(merged['files'][-1]['sha256'], json.loads(p1_before)['files'][-1]['sha256'])
            by_src = {r['source']: r for r in merged['files'] if not r['publish_last']}
            self.assertIn('ep70/supp-only.json', by_src)
            supp_v2_sha = hashlib.sha256(json.dumps({'v': 2}).encode()).hexdigest()
            self.assertEqual(by_src['data/industry-map-series-state.json']['sha256'], supp_v2_sha)
            # If supplement is UPLOAD_INTENT_UNKNOWN, never deduct unproven supplement files.
            supp_state.write_text(json.dumps({
                'status': 'UPLOAD_INTENT_UNKNOWN', 'date': self.fri_date, 'slot': 'fri', 'feed_number': 'supplement',
                'stage': 'upload', 'preparation': ready_s,
            }))
            self.assertEqual(m.build_prior_deliveries(state, self.fri_date, 'ep70', str(p1_final), root / 'prior-2.json', mac_local=False), str(p1_final))

    def test_jp82_section4_keys_accepted_and_invalid_keys_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; state.mkdir()
            for date, slot in ((self.wed_date, 'wed'), (self.fri_date, 'fri')):
                key = f'{date}-{slot}-supplement'
                st = {'status': 'STOPPED', 'date': date, 'slot': slot, 'feed_number': 'supplement',
                      'stage': 'upload', 'reason': 'DRIVE_API_RESULT_UNKNOWN_READBACK_REQUIRED',
                      'preparation': {'episode': 'ep70', 'status': 'READY_PARTIAL'},
                      'upload': {'status': 'STOPPED', 'reason': 'DRIVE_API_RESULT_UNKNOWN_READBACK_REQUIRED'}}
                plan = m.failure_notice_plan(key, st)
                self.assertEqual((plan['key'], plan['feed_number'], plan['slot']), (key, 'supplement', slot))
                coord = root / 'coord.md'
                calls = []
                def runner(command, **kwargs):
                    calls.append(command)
                    return subprocess.CompletedProcess(command, 0, '{"action":"notified"}', '')
                alert = m.alert_friday_stop(st, coordination=coord, notification_root=root, runner=runner)
                self.assertEqual(alert['key'], key)
                self.assertIn(json.dumps('補送')[1:-1], calls[-1][3])
            # Invalid keys remain rejected.
            for bad in ('2026-11-04-wed-1', '2026-11-04-wed-2', '2026-11-06-fri', '2026-11-06-fri-3', '2026-11-04-wed-mainline'):
                with self.assertRaisesRegex(ValueError, 'FAILURE_NOTICE_SLOT_INVALID'):
                    m.failure_notice_plan(bad, {'status': 'STOPPED', 'stage': 'upload', 'date': bad[:10], 'slot': 'wed' if 'wed' in bad else 'fri', 'feed_number': 'supplement'})
            for bad in ('2026-11-04-wed-1', '2026-11-04-wed-2', '2026-11-06-fri-3', '2026-11-04-wed-mainline'):
                with self.assertRaisesRegex(ValueError, 'RECOVERY_KEY_INVALID'):
                    m.recover_readback(state, bad, root / 'r.json', '0' * 64)
            # unsent_names fallback for supplement points to brief.research.json, not session-packet.json.
            names, _ = m.unsent_names({}, {}, 'STOPPED', False, supplement=True)
            self.assertEqual(names, ['brief.research.json'])
            # recover_readback accepts valid -supplement key.
            ready_s, deliv_s, _ = self._pack_fixture(root, episode='ep69', date=self.wed_date, slot='wed', supplement=True, core_ready=True)
            key = f'{self.wed_date}-wed-supplement'
            (state / f'{key}.json').write_text(json.dumps({
                'status': 'UPLOAD_INTENT_UNKNOWN', 'date': self.wed_date, 'slot': 'wed',
                'feed_number': 'supplement', 'stage': 'upload', 'preparation': ready_s,
            }))
            rec_file = root / 'rec.json'
            rec_raw = json.dumps({**deliv_s, 'event_log_path': 'fixture-events.json', 'event_log_sha256': '0' * 64}).encode()
            rec_file.write_bytes(rec_raw)
            with patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d):
                res = m.recover_readback(state, key, rec_file, hashlib.sha256(rec_raw).hexdigest())
            self.assertEqual(res['status'], 'DONE', res)

    def test_jp82_fix2_execute_supplement_reuses_noop_and_stops_after_cutoff_without_noop(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; state.mkdir()
            _, deliv1, p1_final = self._pack_fixture(root, core_ready=False)
            p1_done = {'status': 'DONE', 'date': self.wed_date, 'slot': 'wed',
                       'preparation': {'status': 'READY_PARTIAL', 'episode': 'ep69', 'core_ready': False},
                       'upload': deliv1}
            # Existing noop receipt -> returns NO_NEW_FILES immediately without calling prepare.
            noop = state / f'noops/{self.wed_date}-wed-supplement.json'
            noop.parent.mkdir(parents=True)
            noop.write_text(json.dumps({'status': 'NO_NEW_FILES', 'date': self.wed_date,
                                        'slot': 'wed', 'feed_number': 'supplement', 'episode': 'ep69'}))
            with patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d):
                reused = m.execute_supplement(
                    datetime.datetime(2026, 11, 4, 17, 15, tzinfo=m.TAIPEI), state,
                    lambda *a, **kw: self.fail('must reuse noop'), self.fail, p1_done)
            self.assertEqual((reused['status'], reused['receipt']), ('NO_NEW_FILES', str(noop)))
            # Without noop, starting after cutoff stops with alert in main().
            noop.unlink()
            (state / f'{self.wed_date}-wed.json').write_text(json.dumps(p1_done))
            class Clock(datetime.datetime):
                @classmethod
                def now(cls, tz=None): return cls(2026, 11, 4, 9, 15, tzinfo=datetime.timezone.utc).astimezone(tz)
            def wait_stop(command, **kwargs):
                return subprocess.CompletedProcess(command, 3, json.dumps({
                    'status': 'STOPPED', 'episode': 'ep69', 'reason': '17:10 Taipei cutoff; SOURCE_WINDOW_MISSED',
                    'failure_reason': 'SOURCE_WINDOW_MISSED'}), '')
            with patch.object(m.datetime, 'datetime', Clock), patch.object(m.platform, 'system', return_value='Darwin'), \
                    patch.object(m, 'require_development_host'), patch.object(m.subprocess, 'run', side_effect=wait_stop), \
                    patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d), \
                    patch.object(m, 'publish_failure_notice', return_value=None), \
                    patch.object(m, 'record_stop_alert') as alert, \
                    patch.object(m, 'after_feed', return_value=None):
                with contextlib.redirect_stdout(io.StringIO()):
                    code = m.main(['--state-root', str(state), '--run-root', str(root / 'runs')])
            self.assertEqual(code, 3)
            self.assertEqual(len([c for c in alert.call_args_list if c.args[0].get('feed_number') == 'supplement']), 1)

    def test_jp82_fix3_alert_friday_stop_handles_retryable_for_supplement_and_wed_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); coord = root / 'coord.md'
            calls = []
            def runner(command, **kw):
                calls.append(command)
                return subprocess.CompletedProcess(command, 0, '{"action":"notified"}', '')
            supp_retry = {'status': 'RETRYABLE', 'date': self.wed_date, 'slot': 'wed', 'feed_number': 'supplement',
                          'stage': 'upload', 'reason': 'DRIVE_API_NOT_WRITTEN',
                          'preparation': {'episode': 'ep69'},
                          'upload': {'status': 'RETRYABLE', 'reason': 'DRIVE_API_NOT_WRITTEN'}}
            res = m.alert_friday_stop(supp_retry, coordination=coord, notification_root=root, runner=runner)
            self.assertEqual(res['reason'], 'DRIVE_API_NOT_WRITTEN')
            self.assertIn('RETRYABLE', calls[-1][3])
            wed_retry = {**supp_retry}
            wed_retry.pop('feed_number')
            self.assertIsNotNone(m.alert_friday_stop(wed_retry, coordination=coord, notification_root=root, runner=runner))
            # Friday pack 1 RETRYABLE stays silent (18:40 will retry).
            fri_retry = {**supp_retry, 'date': self.fri_date, 'slot': 'fri', 'feed_number': 1}
            self.assertIsNone(m.alert_friday_stop(fri_retry, coordination=coord, notification_root=root, runner=runner))

    def test_jp82_fix4_friday_supplement_1708_defer_after_feed_skip_and_1720_mainline_alert(self):
        # (a) Too many files for 7s/file before 17:08 -> STOPPED SUPPLEMENT_DEFERRED_TO_SECOND_FEED, no upload intent.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; state.mkdir()
            extra = {f'ep70/f{i}.json': {'i': i} for i in range(10)}
            ready_s, _, _ = self._pack_fixture(root, episode='ep70', date=self.fri_date, slot='fri',
                                               supplement=True, core_ready=True, extra_files=extra)
            class ClockLate(datetime.datetime):
                @classmethod
                def now(cls, tz=None): return cls(2026, 11, 6, 9, 7, 30, tzinfo=datetime.timezone.utc).astimezone(tz)
            saved = {}
            with patch.object(m.datetime, 'datetime', ClockLate), \
                    patch.object(m, 'preflight_upload', side_effect=lambda r: r):
                res = m.run_preparation(
                    {'date': self.fri_date, 'slot': 'fri', 'feed_number': 'supplement'},
                    lambda: ready_s, lambda r: self.fail('must not upload'),
                    lambda v: saved.setdefault('final', v) or v)
            self.assertEqual((res['status'], res['reason']), ('STOPPED', 'SUPPLEMENT_DEFERRED_TO_SECOND_FEED'))
            self.assertNotIn('upload', res)
            plan = m.failure_notice_plan(f'{self.fri_date}-fri-supplement', res)
            self.assertEqual(plan['reason'], 'SUPPLEMENT_DEFERRED_TO_SECOND_FEED')
            # (b) Fits before 17:08 -> uploads normally.
            class ClockOk(datetime.datetime):
                @classmethod
                def now(cls, tz=None): return cls(2026, 11, 6, 9, 0, tzinfo=datetime.timezone.utc).astimezone(tz)
            uploaded = []
            with patch.object(m.datetime, 'datetime', ClockOk), \
                    patch.object(m, 'preflight_upload', side_effect=lambda r: r):
                res_ok = m.run_preparation(
                    {'date': self.fri_date, 'slot': 'fri', 'feed_number': 'supplement'},
                    lambda: ready_s, lambda r: uploaded.append(r) or {'status': 'DONE', 'episode': 'ep70'},
                    lambda v: v)
            self.assertEqual((res_ok['status'], len(uploaded)), ('DONE', 1))
        # (c) & (d) main() skips after_feed after 17:08 and fires mainline alert after 17:20 if no mainline state.
        for hour, minute, expect_skip, expect_mainline_alert in ((17, 10, True, False), (17, 25, True, True), (16, 40, False, False)):
            with self.subTest(hour=hour, minute=minute), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); state = root / 'state'; runs = root / 'runs'
                ready1, deliv1, _ = self._pack_fixture(root, episode='ep70', date=self.fri_date, slot='fri', feed_number=1, core_ready=True)
                class ClockNow(datetime.datetime):
                    calls = 0
                    @classmethod
                    def now(cls, tz=None):
                        cls.calls += 1
                        # First call picks the 15:35 slot; later calls see the post-run wall clock.
                        if cls.calls <= 2:
                            return cls(2026, 11, 6, 7, 40, tzinfo=datetime.timezone.utc).astimezone(tz)
                        return cls(2026, 11, 6, hour - 8, minute, tzinfo=datetime.timezone.utc).astimezone(tz)
                stderr_buf = io.StringIO()
                with patch.object(m.datetime, 'datetime', ClockNow), patch.object(m.platform, 'system', return_value='Darwin'), \
                        patch.object(m, 'require_development_host'), \
                        patch.object(m.subprocess, 'run', side_effect=lambda cmd, **kw: subprocess.CompletedProcess(cmd, 0, json.dumps(ready1), '')), \
                        patch.object(m, 'preflight_upload', side_effect=lambda r: r), \
                        patch.object(m, 'api_upload', return_value=deliv1), \
                        patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d), \
                        patch.object(m, 'after_feed', return_value=None) as after, \
                        patch.object(m, 'record_stop_alert') as alert, \
                        contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(stderr_buf):
                    m.main(['--state-root', str(state), '--run-root', str(runs)])
                if expect_skip:
                    after.assert_not_called()
                    self.assertIn('SKIPPED_BEFORE_MAINLINE', stderr_buf.getvalue())
                else:
                    after.assert_called_once()
                ml_alerts = [c for c in alert.call_args_list if c.args[0].get('feed_number') == 'mainline']
                self.assertEqual(len(ml_alerts), 1 if expect_mainline_alert else 0)

    def test_jp82_fix5_execute_supplement_retries_busy_then_stops(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; state.mkdir()
            _, deliv1, _ = self._pack_fixture(root, core_ready=False)
            p1_done = {'status': 'DONE', 'date': self.wed_date, 'slot': 'wed',
                       'preparation': {'status': 'READY_PARTIAL', 'episode': 'ep69', 'core_ready': False},
                       'upload': deliv1}
            attempts = []
            with patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d), \
                    patch.object(m, 'execute_once', side_effect=lambda *a, **kw: attempts.append(1) or {'status': 'BUSY'}), \
                    patch.object(m.time, 'sleep'):
                res = m.execute_supplement(datetime.datetime(2026, 11, 4, 16, 5, tzinfo=m.TAIPEI),
                                           state, self.fail, self.fail, p1_done)
            self.assertEqual((res['status'], res['reason'], len(attempts)), ('STOPPED', 'DRIVE_WRITER_BUSY', 7))

    def test_jp82_fix7_prepare_mainline_checks_done_supplement_for_drift(self):
        import base64
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; state.mkdir()
            issuance = f'ep70/{m.formal_reader.MAINLINE_ISSUANCE}'
            raw = json.dumps({'episode': 'ep70', 'selection_date': self.fri_date, 'status': 'FROZEN', 'calls': [{'kind': 'CASH'}]}).encode()
            snap = {'episode': 'ep70', 'files': [{'path': issuance, 'bytes': len(raw), 'sha256': m.sha256(raw),
                                                 'base64': base64.b64encode(raw).decode()}]}
            old_sha = 'a' * 64
            with patch.object(m, 'first_feed', return_value=('ep70', None)), \
                    patch.object(m.formal_reader, 'collect', return_value=snap), \
                    patch.object(m, 'delivered_supplement', return_value=[{'source': issuance, 'sha256': old_sha}]):
                with self.assertRaisesRegex(ValueError, 'FIRST_FEED_MAINLINE_DRIFT'):
                    m.prepare_mainline(self.fri_date, state, root / 'runs')

    def test_jp82_fix10_unsent_names_excludes_publish_last_in_supplement(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            ready_s, _, _ = self._pack_fixture(root, core_ready=True, supplement=True,
                                               extra_files={'ep69/new.json': {'code': '9991'}})
            names, _ = m.unsent_names(ready_s, {}, 'STOPPED', False, supplement=True)
            self.assertNotIn('session-packet.json', names)
            self.assertIn('new.json', names)

    def test_jp82_fix11_build_prior_deliveries_handles_existing_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; state.mkdir()
            _, deliv1, p1_final = self._pack_fixture(root, episode='ep70', date=self.fri_date, slot='fri', feed_number=1, core_ready=False)
            ready_s, deliv_s, _ = self._pack_fixture(root, episode='ep70', date=self.fri_date, slot='fri', supplement=True,
                                                     previous_manifest=p1_final, core_ready=True, extra_files={'ep70/s1.json': {'a': 1}})
            (state / f'{self.fri_date}-fri-supplement.json').write_text(json.dumps({
                'status': 'DONE', 'date': self.fri_date, 'slot': 'fri', 'feed_number': 'supplement',
                'preparation': ready_s, 'upload': deliv_s}))
            out_path = root / 'prior-deliveries.json'
            with patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d):
                first = m.build_prior_deliveries(state, self.fri_date, 'ep70', str(p1_final), out_path, mac_local=False)
                same = m.build_prior_deliveries(state, self.fri_date, 'ep70', str(p1_final), out_path, mac_local=False)
                self.assertEqual(same, first)
                out_path.write_text('{"different":true}\n')
                rotated = m.build_prior_deliveries(state, self.fri_date, 'ep70', str(p1_final), out_path, mac_local=False)
                self.assertNotEqual(rotated, str(out_path))
                self.assertTrue(Path(rotated).is_file())

    def test_jp82_fix14_supplement_cutoff_alert_uses_last_reason_code(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); coord = root / 'coord.md'
            for reason_code in ('SOURCE_REFERENCE_BINDING_MISMATCH', 'RESEARCH_BRIEF_IDENTITY_OR_INPUTS_MISMATCH'):
                st = {'status': 'STOPPED', 'date': self.wed_date, 'slot': 'wed', 'feed_number': 'supplement',
                      'stage': 'prepare', 'reason': f'17:10 Taipei cutoff; {reason_code}: ep69/cowork/brief.research.json',
                      'episode': 'ep69', 'preparation': None}
                self.assertEqual(m.stop_reason_code(st), reason_code)
                calls = []
                def runner(command, **kw):
                    calls.append(command)
                    return subprocess.CompletedProcess(command, 0, '{"action":"notified"}', '')
                alert = m.alert_friday_stop(st, coordination=coord, notification_root=root, runner=runner)
                self.assertEqual(alert['reason'], reason_code)
                self.assertIn(json.dumps('補送')[1:-1], calls[-1][3])

    def test_jp82_t11_non_mac_local_no_1720_mainline_alert_and_error_logs_stderr(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; runs = root / 'runs'
            ready1, deliv1, _ = self._pack_fixture(root, episode='ep70', date=self.fri_date, slot='fri', feed_number=1, core_ready=True)
            class ClockNow(datetime.datetime):
                calls = 0
                @classmethod
                def now(cls, tz=None):
                    cls.calls += 1
                    if cls.calls <= 2:
                        return cls(2026, 11, 6, 7, 40, tzinfo=datetime.timezone.utc).astimezone(tz)
                    return cls(2026, 11, 6, 9, 25, tzinfo=datetime.timezone.utc).astimezone(tz)
            bridge_dir = root / 'bridge'; bridge_dir.mkdir()
            with patch.object(m, 'ROOT', root), \
                    patch.object(m, 'UPLOADER', root / 'uploader.py'), \
                    patch.object(m.datetime, 'datetime', ClockNow), \
                    patch.object(m.platform, 'system', return_value='Linux'), \
                    patch.object(m, 'require_development_host'), \
                    patch.object(m.subprocess, 'run', side_effect=lambda cmd, **kw: subprocess.CompletedProcess(cmd, 0, json.dumps(ready1), '')), \
                    patch.object(m, 'preflight_upload', side_effect=lambda r: r), \
                    patch.object(m, 'api_upload', return_value=deliv1), \
                    patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d), \
                    patch.object(m, 'record_stop_alert') as alert, \
                    contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                (root / 'uploader.py').write_text('')
                bridge_file = root / 'podcast/tools/lib/drive-session/bridge-exec.mjs'
                bridge_file.parent.mkdir(parents=True)
                bridge_file.write_text('')
                m.main(['--state-root', str(state), '--run-root', str(runs)])
            ml_alerts = [c for c in alert.call_args_list if c.args[0].get('feed_number') == 'mainline']
            self.assertEqual(len(ml_alerts), 0)
        # On Darwin, exception from record_stop_alert logs one JSON line with error_type to stderr.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; runs = root / 'runs'
            ready1, deliv1, _ = self._pack_fixture(root, episode='ep70', date=self.fri_date, slot='fri', feed_number=1, core_ready=True)
            class ClockMac(datetime.datetime):
                calls = 0
                @classmethod
                def now(cls, tz=None):
                    cls.calls += 1
                    if cls.calls <= 2:
                        return cls(2026, 11, 6, 7, 40, tzinfo=datetime.timezone.utc).astimezone(tz)
                    return cls(2026, 11, 6, 9, 25, tzinfo=datetime.timezone.utc).astimezone(tz)
            def boom(res, run_root):
                if res.get('feed_number') == 'mainline':
                    raise RuntimeError('alert failed')
            stderr_buf = io.StringIO()
            with patch.object(m.datetime, 'datetime', ClockMac), \
                    patch.object(m.platform, 'system', return_value='Darwin'), \
                    patch.object(m, 'require_development_host'), \
                    patch.object(m.subprocess, 'run', side_effect=lambda cmd, **kw: subprocess.CompletedProcess(cmd, 0, json.dumps(ready1), '')), \
                    patch.object(m, 'preflight_upload', side_effect=lambda r: r), \
                    patch.object(m, 'api_upload', return_value=deliv1), \
                    patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d), \
                    patch.object(m, 'after_feed', return_value=None), \
                    patch.object(m, 'record_stop_alert', side_effect=boom), \
                    contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(stderr_buf):
                m.main(['--state-root', str(state), '--run-root', str(runs)])
            lines = [json.loads(line) for line in stderr_buf.getvalue().splitlines() if line.startswith('{')]
            self.assertTrue(any(row.get('status') == 'MAINLINE_BUSY_ALERT_ERROR' and row.get('error_type') == 'RuntimeError' for row in lines), lines)

    def test_jp82_t11_prepare_mainline_ignores_corrupt_supplement_state_and_logs_stderr(self):
        import base64
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; state.mkdir()
            (state / f'{self.fri_date}-fri-supplement.json').write_text('{corrupt json')
            issuance = f'ep70/{m.formal_reader.MAINLINE_ISSUANCE}'
            raw = json.dumps({'episode': 'ep70', 'selection_date': self.fri_date, 'status': 'FROZEN', 'calls': [{'kind': 'CASH'}]}).encode()
            snap = {'episode': 'ep70', 'files': [{'path': issuance, 'bytes': len(raw), 'sha256': m.sha256(raw),
                                                 'base64': base64.b64encode(raw).decode()}]}
            stderr_buf = io.StringIO()
            with patch.object(m, 'first_feed', return_value=('ep70', None)), \
                    patch.object(m.formal_reader, 'collect', return_value=snap), \
                    contextlib.redirect_stderr(stderr_buf):
                res = m.prepare_mainline(self.fri_date, state, root / 'runs')
            self.assertEqual(res['status'], 'READY')
            lines = [json.loads(line) for line in stderr_buf.getvalue().splitlines() if line.startswith('{')]
            self.assertTrue(any(row.get('status') == 'MAINLINE_SUPPLEMENT_CHECK_IGNORED' and row.get('error_type') == 'JSONDecodeError' for row in lines), lines)

    def test_jp82_r2_brief_withheld_done_alerts_only_terminal_slots_and_dedupes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); coord = root / 'coord.md'
            config = root / 'data/production-notify/telegram-channel.json'
            config.parent.mkdir(parents=True)
            config.write_text(json.dumps({'enabled': True, 'env_file': str(root / 'unused')}))
            sent_titles = []
            def runner(command, **kw):
                sent_titles.append(command[3])
                command[3] = command[3].replace('sendOpsAlert({',
                    'sendOpsAlert({env:{},transport:async()=>({outcome:"sent"}),')
                return subprocess.run(command, **kw)
            prep = {'episode': 'ep70', 'status': 'READY_PARTIAL', 'brief_withheld': 'SOURCE_REFERENCE_BINDING_MISMATCH: ep70/r.json'}
            # Pack 1 (Wed & Fri) with brief_withheld -> silent (supplement follows).
            for date, slot, extra in ((self.wed_date, 'wed', {}), (self.fri_date, 'fri', {'feed_number': 1})):
                self.assertIsNone(m.alert_friday_stop(
                    {'status': 'DONE', 'date': date, 'slot': slot, 'preparation': prep, **extra},
                    coordination=coord, notification_root=root, runner=self.fail))
            # Terminal slots (Wed supp, Fri supp, Fri feed 2, Fri late_first) -> alert once, ALREADY_DONE dedupes.
            cases = [
                (self.wed_date, 'wed', {'feed_number': 'supplement'}, '2026-11-04-wed-supplement'),
                (self.fri_date, 'fri', {'feed_number': 'supplement'}, '2026-11-06-fri-supplement'),
                (self.fri_date, 'fri', {'feed_number': 2}, '2026-11-06-fri-2'),
                ('2026-11-13', 'fri', {'feed_number': 1, 'fallback_first': True}, '2026-11-13-fri-2'),
            ]
            for date, slot, extra, expected_key in cases:
                st = {'status': 'DONE', 'date': date, 'slot': slot, 'stage': 'upload', 'preparation': prep, **extra}
                first = m.alert_friday_stop(st, coordination=coord, notification_root=root, runner=runner)
                again = m.alert_friday_stop({'status': 'ALREADY_DONE', 'date': date, 'slot': slot, 'previous': st, **extra},
                                            coordination=coord, notification_root=root, runner=runner)
                self.assertEqual(first['key'], expected_key)
                self.assertEqual(first['status'], ('FRIDAY' if slot == 'fri' else 'WEDNESDAY') + '_FEED_BRIEF_WITHHELD')
                self.assertEqual((first['notification']['action'], again['notification']['action']), ('notified', 'deduped'))
                self.assertIn(json.dumps('缺研究重點')[1:-1], sent_titles[-1])
                self.assertIn('SOURCE_REFERENCE_BINDING_MISMATCH', first['reason'])
            log_text = (config.parent / 'log.jsonl').read_text()
            self.assertEqual(len(log_text.splitlines()), 4)
            # main() calls record_stop_alert on supplement DONE and keeps exit code 0.
            state = root / 'state'; state.mkdir()
            ready1, deliv1, p1_final = self._pack_fixture(root, episode='ep70', date=self.fri_date, slot='fri', feed_number=1, core_ready=False)
            ready_s, deliv_s, _ = self._pack_fixture(root, episode='ep70', date=self.fri_date, slot='fri', supplement=True, previous_manifest=p1_final, core_ready=False)
            ready_s['brief_withheld'] = 'SOURCE_REFERENCE_BINDING_MISMATCH: ep70/r.json'
            class Clock(datetime.datetime):
                @classmethod
                def now(cls, tz=None): return cls(2026, 11, 6, 8, 25, tzinfo=datetime.timezone.utc).astimezone(tz)
            def wait_runner(cmd, **kw):
                chosen = ready_s if '--supplement' in cmd else ready1
                return subprocess.CompletedProcess(cmd, 0, json.dumps(chosen), '')
            def fake_upload(r):
                return deliv_s if r.get('feed_number') == 'supplement' else deliv1
            with patch.object(m.datetime, 'datetime', Clock), patch.object(m.platform, 'system', return_value='Darwin'), \
                    patch.object(m, 'require_development_host'), patch.object(m.subprocess, 'run', side_effect=wait_runner), \
                    patch.object(m, 'preflight_upload', side_effect=lambda r: r), \
                    patch.object(m, 'api_upload', side_effect=fake_upload), \
                    patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d), \
                    patch.object(m, 'after_feed', return_value=None), \
                    patch.object(m, 'record_stop_alert') as alert, \
                    contextlib.redirect_stdout(io.StringIO()):
                code = m.main(['--state-root', str(state), '--run-root', str(root / 'runs')])
            self.assertEqual(code, 0)
            self.assertTrue(any(c.args[0].get('feed_number') == 'supplement' and c.args[0].get('status') == 'DONE' for c in alert.call_args_list))

    def test_jp82_r2_supplement_stop_and_retryable_appends_numbers_missing_when_pack1_not_numbers_ready(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); coord = root / 'coord.md'
            bodies = []
            def runner(command, **kw):
                bodies.append(command[-1])
                return subprocess.CompletedProcess(command, 0, '{"action":"notified"}', '')
            for status in ('STOPPED', 'RETRYABLE'):
                st = {'status': status, 'date': self.fri_date, 'slot': 'fri', 'feed_number': 'supplement',
                      'first_pack_numbers_ready': False, 'stage': 'prepare',
                      'reason': '16:30 Taipei cutoff; SOURCE_REFERENCE_BINDING_MISMATCH: ep70/r.json',
                      'episode': 'ep70', 'preparation': None}
                m.alert_friday_stop(st, coordination=coord, notification_root=root, runner=runner)
                self.assertIn('今天的數字也還沒送到', bodies[-1])
            st_ok = {'status': 'STOPPED', 'date': self.wed_date, 'slot': 'wed', 'feed_number': 'supplement',
                     'first_pack_numbers_ready': True, 'stage': 'prepare',
                     'reason': '17:10 Taipei cutoff; SOURCE_REFERENCE_BINDING_MISMATCH: ep69/r.json',
                     'episode': 'ep69', 'preparation': None}
            m.alert_friday_stop(st_ok, coordination=coord, notification_root=root, runner=runner)
            self.assertNotIn('今天的數字也還沒送到', bodies[-1])

    def test_jp82_r2_friday_1840_feed2_and_late_first_retryable_alerts(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); coord = root / 'coord.md'
            titles = []
            def runner(command, **kw):
                titles.append(command[3])
                return subprocess.CompletedProcess(command, 0, '{"action":"notified"}', '')
            for extra in ({'feed_number': 2}, {'feed_number': 1, 'fallback_first': True}):
                st = {'status': 'RETRYABLE', 'date': self.fri_date, 'slot': 'fri', 'stage': 'upload',
                      'reason': 'DRIVE_API_NOT_WRITTEN', 'preparation': {'episode': 'ep70'},
                      'upload': {'status': 'RETRYABLE', 'reason': 'DRIVE_API_NOT_WRITTEN'}, **extra}
                res = m.alert_friday_stop(st, coordination=coord, notification_root=root, runner=runner)
                self.assertIsNotNone(res)
                self.assertEqual(res['key'], f'{self.fri_date}-fri-2')
                self.assertIn('RETRYABLE', titles[-1])
            fri1 = {'status': 'RETRYABLE', 'date': self.fri_date, 'slot': 'fri', 'feed_number': 1,
                    'stage': 'upload', 'reason': 'DRIVE_API_NOT_WRITTEN', 'preparation': {'episode': 'ep70'},
                    'upload': {'status': 'RETRYABLE', 'reason': 'DRIVE_API_NOT_WRITTEN'}}
            self.assertIsNone(m.alert_friday_stop(fri1, coordination=coord, notification_root=root, runner=self.fail))

    def test_jp82_fix5_brief_withheld_alert_wording_and_numbers_missing_flag(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); coord = root / 'coord.md'; state = root / 'state'; state.mkdir()
            config = root / 'data/production-notify/telegram-channel.json'
            config.parent.mkdir(parents=True)
            config.write_text(json.dumps({'enabled': True, 'env_file': str(root / 'unused')}))
            bodies = []
            def runner(command, **kw):
                bodies.append(command[-1])
                command[3] = command[3].replace('sendOpsAlert({',
                    'sendOpsAlert({env:{},transport:async()=>({outcome:"sent"}),')
                return subprocess.run(command, **kw)
            expected_text = '研究重點這次核對不過，這一批沒送它（當天前面送過的仍在）；其他新檔已送'
            # Pack 1 already delivered brief + numbers; 18:40 mismatched -> new wording, NO numbers-missing suffix, dedupes.
            st_has_num = {
                'status': 'DONE', 'date': self.fri_date, 'slot': 'fri', 'feed_number': 2, 'stage': 'upload',
                'preparation': {'episode': 'ep70', 'status': 'READY_PARTIAL', 'numbers_ready': True,
                                'brief_withheld': 'SOURCE_REFERENCE_BINDING_MISMATCH: ep70/r.json'},
            }
            first = m.alert_friday_stop(st_has_num, coordination=coord, notification_root=root, runner=runner)
            again = m.alert_friday_stop({**st_has_num, 'status': 'ALREADY_DONE', 'previous': st_has_num},
                                        coordination=coord, notification_root=root, runner=runner)
            self.assertEqual((first['notification']['action'], again['notification']['action']), ('notified', 'deduped'))
            self.assertIn(expected_text, bodies[-1])
            self.assertNotIn('今天的數字也還沒送到', bodies[-1])
            # Both brief AND numbers missing -> appends 今天的數字也還沒送到.
            st_no_num = {
                'status': 'DONE', 'date': self.wed_date, 'slot': 'wed', 'feed_number': 'supplement', 'stage': 'upload',
                'preparation': {'episode': 'ep69', 'status': 'READY_PARTIAL', 'numbers_ready': False,
                                'brief_withheld': 'SOURCE_REFERENCE_BINDING_MISMATCH: ep69/r.json'},
            }
            m.alert_friday_stop(st_no_num, coordination=coord, notification_root=root, runner=runner)
            self.assertIn(expected_text, bodies[-1])
            self.assertIn('今天的數字也還沒送到', bodies[-1])
            # stop_reason_code preserves both vanished-brief codes.
            self.assertEqual(m.stop_reason_code({'reason': '16:30 Taipei cutoff; WITHOUT_BRIEF_REQUIRES_PRESENT_BRIEF'}),
                             'WITHOUT_BRIEF_REQUIRES_PRESENT_BRIEF')
            self.assertEqual(m.stop_reason_code({'reason': '16:30 Taipei cutoff; SOURCE_SKIPPED_BRIEF_MISSING: ep69/cowork/brief.research.json'}),
                             'SOURCE_SKIPPED_BRIEF_MISSING')
            # build_prior_deliveries sets supplement_delivered only for DONE supplement.
            _, deliv1, p1_final = self._pack_fixture(root, episode='ep70', date=self.fri_date, slot='fri', feed_number=1, core_ready=False)
            ready_s, deliv_s, _ = self._pack_fixture(root, episode='ep70', date=self.fri_date, slot='fri', supplement=True,
                                                     previous_manifest=p1_final, core_ready=True, extra_files={'ep70/s1.json': {'a': 1}})
            (state / f'{self.fri_date}-fri-supplement.json').write_text(json.dumps({
                'status': 'DONE', 'date': self.fri_date, 'slot': 'fri', 'feed_number': 'supplement',
                'preparation': ready_s, 'upload': deliv_s}))
            with patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d):
                derived = Path(m.build_prior_deliveries(state, self.fri_date, 'ep70', str(p1_final), root / 'prior.json', mac_local=False))
            self.assertTrue(json.loads(derived.read_text()).get('supplement_delivered'))

    def test_jp97_supplement_deferred_to_second_feed_telegram_title_and_body(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            coord = root / 'coord.md'
            calls = []
            def runner(command, **kw):
                calls.append((command[3], command[-1]))
                return subprocess.CompletedProcess(command, 0, '{"action":"notified"}', '')

            st_deferred = {
                'status': 'STOPPED', 'date': self.fri_date, 'slot': 'fri',
                'feed_number': 'supplement', 'stage': 'prepare',
                'reason': 'SUPPLEMENT_DEFERRED_TO_SECOND_FEED',
                'episode': 'ep88', 'preparation': None,
            }
            alert1 = m.alert_friday_stop(st_deferred, coordination=coord, notification_root=root, runner=runner)
            script1, body1 = calls[-1]
            expected_title = json.dumps('週五放料補送改跟第 2 包一起送')[1:-1]
            old_title = json.dumps('週五放料補送 STOPPED')[1:-1]
            self.assertIn(expected_title, script1)
            self.assertNotIn(old_title, script1)
            self.assertTrue(body1.startswith('研究重點會在 18:40 那包送'), body1)
            self.assertIn('ep88', body1)
            self.assertIn('reason=SUPPLEMENT_DEFERRED_TO_SECOND_FEED', body1)
            self.assertEqual(alert1['status'], 'FRIDAY_FEED_STOPPED')
            self.assertEqual(alert1['reason'], 'SUPPLEMENT_DEFERRED_TO_SECOND_FEED')
            coord_lines = coord.read_text().splitlines()
            self.assertIn('STOPPED ep88 2026-11-06-fri-supplement stage=prepare reason=SUPPLEMENT_DEFERRED_TO_SECOND_FEED', coord_lines[-1])

            # ALREADY_STOPPED wrapping the same deferred stop keeps the new title and first sentence
            st_already = {'status': 'ALREADY_STOPPED', 'date': self.fri_date, 'slot': 'fri',
                          'feed_number': 'supplement', 'previous': st_deferred}
            m.alert_friday_stop(st_already, coordination=coord, notification_root=root, runner=runner)
            script2, body2 = calls[-1]
            self.assertIn(expected_title, script2)
            self.assertTrue(body2.startswith('研究重點會在 18:40 那包送'), body2)

            # Other Friday supplement STOPPED reasons keep the original title and body
            st_other = {**st_deferred, 'reason': 'DRIVE_WRITER_BUSY'}
            m.alert_friday_stop(st_other, coordination=coord, notification_root=root, runner=runner)
            script3, body3 = calls[-1]
            self.assertIn(old_title, script3)
            self.assertNotIn('研究重點會在 18:40 那包送', body3)

    def test_jp122_ep86_1840_already_published_quiet_exit_when_pack1_done(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; state.mkdir(); runs = root / 'runs'
            date = '2027-01-01'
            ready1, deliv1, _ = self._pack_fixture(root, episode='ep86', date=date, slot='fri', feed_number=1, core_ready=True)
            (state / f'{date}-fri-1.json').write_text(json.dumps({
                'status': 'DONE', 'date': date, 'slot': 'fri', 'feed_number': 1,
                'preparation': ready1, 'upload': deliv1,
            }))
            class Clock(datetime.datetime):
                @classmethod
                def now(cls, tz=None): return cls(2027, 1, 1, 10, 40, tzinfo=datetime.timezone.utc).astimezone(tz)
            def wait_pub(command, **kwargs):
                return subprocess.CompletedProcess(command, 3, json.dumps({
                    'status': 'STOPPED', 'episode': 'ep86', 'reason': 'EPISODE_ALREADY_PUBLISHED',
                    'failure_reason': 'EPISODE_ALREADY_PUBLISHED'}), '')
            stdout_buf, stderr_buf = io.StringIO(), io.StringIO()
            alert_returns = []
            orig_alert = m.alert_friday_stop
            def spy_alert(*a, **kw):
                val = orig_alert(*a, **kw)
                alert_returns.append(val)
                return val
            with patch.object(m.datetime, 'datetime', Clock), patch.object(m.platform, 'system', return_value='Darwin'), \
                    patch.object(m, 'require_development_host'), patch.object(m.subprocess, 'run', side_effect=wait_pub), \
                    patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d), \
                    patch.object(m, 'api_upload', side_effect=AssertionError('must not upload')), \
                    patch.object(m, 'publish_failure_notice', side_effect=AssertionError('must not publish failure notice')), \
                    patch.object(m, 'alert_friday_stop', side_effect=spy_alert), \
                    patch.object(m, 'batch_receipt_after_feed', side_effect=AssertionError('must not run batch receipt')), \
                    contextlib.redirect_stdout(stdout_buf), contextlib.redirect_stderr(stderr_buf):
                code = m.main(['--state-root', str(state), '--run-root', str(runs)])
            self.assertEqual(code, 0)
            self.assertIn('這集已上架，不用再放', stderr_buf.getvalue())
            out = json.loads(stdout_buf.getvalue().strip().splitlines()[-1])
            self.assertEqual((out['status'], out['external_mutations']), ('ALREADY_PUBLISHED', 0))
            self.assertFalse((state / f'{date}-fri-2.json').exists())
            self.assertTrue((state / f'noops/{date}-fri-2.json').is_file())
            self.assertEqual(alert_returns, [None])
            # Flipping back to in_production and rerunning 18:40 re-checks the registry and delivers normally (never stuck on old noop).
            ready2, deliv2, _ = self._pack_fixture(root, episode='ep86', date=date, slot='fri', feed_number=2, previous_manifest=ready1['manifest'], core_ready=True)
            def wait_ok(command, **kwargs):
                return subprocess.CompletedProcess(command, 0, json.dumps(ready2), '')
            with patch.object(m.datetime, 'datetime', Clock), patch.object(m.platform, 'system', return_value='Darwin'), \
                    patch.object(m, 'require_development_host'), patch.object(m.subprocess, 'run', side_effect=wait_ok), \
                    patch.object(m, 'preflight_upload', side_effect=lambda r: r), \
                    patch.object(m, 'api_upload', return_value=deliv2) as upload_spy, \
                    patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d), \
                    patch.object(m, 'after_feed', return_value=None), \
                    contextlib.redirect_stdout(io.StringIO()):
                code2 = m.main(['--state-root', str(state), '--run-root', str(runs)])
            self.assertEqual(code2, 0)
            upload_spy.assert_called_once()
            self.assertEqual(json.loads((state / f'{date}-fri-2.json').read_text())['status'], 'DONE')

    def test_jp122_supplement_already_published_exits_quietly(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; state.mkdir()
            date = '2027-01-01'
            ready1, deliv1, _ = self._pack_fixture(root, episode='ep86', date=date, slot='fri', feed_number=1, core_ready=False)
            p1_done = {'status': 'DONE', 'date': date, 'slot': 'fri', 'feed_number': 1,
                       'preparation': ready1, 'upload': deliv1}
            stderr_buf = io.StringIO()
            with patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d), \
                    contextlib.redirect_stderr(stderr_buf):
                res = m.execute_supplement(
                    datetime.datetime(2027, 1, 1, 16, 10, tzinfo=m.TAIPEI), state,
                    lambda *a, **kw: {'status': 'STOPPED', 'episode': 'ep86', 'reason': 'EPISODE_ALREADY_PUBLISHED',
                                      'pointer': {'failure_reason': 'EPISODE_ALREADY_PUBLISHED'}},
                    self.fail, p1_done)
            self.assertEqual((res['status'], res['external_mutations']), ('ALREADY_PUBLISHED', 0))
            self.assertIn('這集已上架，不用再放', stderr_buf.getvalue())
            self.assertTrue((state / f'noops/{date}-fri-supplement.json').is_file())
            self.assertIsNone(m.alert_friday_stop(res, coordination=root / 'coord.md', notification_root=root, runner=self.fail))

    def test_jp122_all_five_failure_scenarios_notify(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); coord = root / 'coord.md'
            calls = []
            def runner(command, **kw):
                calls.append((command[3], command[-1]))
                return subprocess.CompletedProcess(command, 0, '{"action":"notified"}', '')
            date = '2027-01-08'

            # 1) Registry unreadable -> STOPPED, notifies.
            r1 = m.alert_friday_stop({
                'status': 'STOPPED', 'date': date, 'slot': 'fri', 'feed_number': 1,
                'stage': 'prepare', 'reason': 'LOCAL_SOURCE_IO_EIO', 'episode': 'ep88',
            }, coordination=coord, notification_root=root, runner=runner)
            self.assertEqual(r1['reason'], 'LOCAL_SOURCE_IO_EIO')

            # 2) Wrong status -> STOPPED, notifies.
            r2 = m.alert_friday_stop({
                'status': 'STOPPED', 'date': date, 'slot': 'fri', 'feed_number': 1,
                'stage': 'prepare', 'reason': 'CURRENT_WRITABLE_FORMAL_EPISODE_REQUIRED', 'episode': 'ep88',
            }, coordination=coord, notification_root=root, runner=runner)
            self.assertIsNotNone(r2)

            # 3) Already published BUT pack 1 NOT sent (pack 1 and Friday 18:40 fallback_first) -> notifies clearly.
            for extra, expected_key in (({'feed_number': 1}, f'{date}-fri-1'),
                                        ({'feed_number': 1, 'fallback_first': True}, f'{date}-fri-2')):
                r3 = m.alert_friday_stop({
                    'status': 'STOPPED', 'date': date, 'slot': 'fri',
                    'stage': 'prepare', 'reason': 'EPISODE_ALREADY_PUBLISHED', 'episode': 'ep88', **extra,
                }, coordination=coord, notification_root=root, runner=runner)
                self.assertEqual((r3['key'], r3['reason']), (expected_key, 'EPISODE_ALREADY_PUBLISHED'))
                self.assertIn('這集已上架，第一包沒送過', calls[-1][1])

            # 4) Brief not produced (NO_NEW_FILES with brief_missing=True AND DONE terminal with missing producer brief) -> notifies.
            r4a = m.alert_friday_stop({
                'status': 'NO_NEW_FILES', 'date': date, 'slot': 'fri', 'feed_number': 'supplement',
                'brief_missing': True, 'first_pack_numbers_ready': False, 'episode': 'ep88',
            }, coordination=coord, notification_root=root, runner=runner)
            self.assertEqual((r4a['status'], r4a['reason']), ('FRIDAY_FEED_BRIEF_MISSING', 'BRIEF_NOT_PRODUCED'))
            self.assertIn(json.dumps('缺研究重點')[1:-1], calls[-1][0])
            self.assertIn('研究重點沒產出，它帶的原件這次沒送', calls[-1][1])
            self.assertIn('今天的數字也還沒送到', calls[-1][1])

            r4b = m.alert_friday_stop({
                'status': 'DONE', 'date': date, 'slot': 'fri', 'feed_number': 2, 'stage': 'upload',
                'preparation': {'episode': 'ep88', 'status': 'READY_PARTIAL', 'numbers_ready': True,
                                'core_gaps': ['ep88/cowork/brief.research.json: missing producer brief']},
            }, coordination=coord, notification_root=root, runner=runner)
            self.assertEqual((r4b['status'], r4b['reason']), ('FRIDAY_FEED_BRIEF_MISSING', 'BRIEF_NOT_PRODUCED'))
            self.assertIn('研究重點沒產出，它帶的原件這次沒送', calls[-1][1])
            self.assertNotIn('今天的數字也還沒送到', calls[-1][1])

            # 5) Brief verification failed -> notifies with updated wording.
            r5 = m.alert_friday_stop({
                'status': 'DONE', 'date': date, 'slot': 'fri', 'feed_number': 2, 'stage': 'upload',
                'preparation': {'episode': 'ep88', 'status': 'READY_PARTIAL', 'numbers_ready': True,
                                'brief_withheld': 'SOURCE_REFERENCE_BINDING_MISMATCH: ep88/r.json'},
            }, coordination=coord, notification_root=root, runner=runner)
            self.assertEqual(r5['status'], 'FRIDAY_FEED_BRIEF_WITHHELD')
            self.assertIn('研究重點核對不過，它帶的原件這次沒送', calls[-1][1])

            # End-to-end: main() with pack 1 absent and EPISODE_ALREADY_PUBLISHED returns exit 3 and notifies.
            state = root / 'state-nopack1'; state.mkdir()
            class Clock(datetime.datetime):
                @classmethod
                def now(cls, tz=None): return cls(2027, 1, 8, 10, 40, tzinfo=datetime.timezone.utc).astimezone(tz)
            def wait_pub(command, **kwargs):
                return subprocess.CompletedProcess(command, 3, json.dumps({
                    'status': 'STOPPED', 'episode': 'ep88', 'reason': 'EPISODE_ALREADY_PUBLISHED',
                    'failure_reason': 'EPISODE_ALREADY_PUBLISHED'}), '')
            with patch.object(m.datetime, 'datetime', Clock), patch.object(m.platform, 'system', return_value='Darwin'), \
                    patch.object(m, 'require_development_host'), patch.object(m.subprocess, 'run', side_effect=wait_pub), \
                    patch.object(m, 'publish_failure_notice', return_value=None), \
                    patch.object(m, 'record_stop_alert') as alert_mock, \
                    contextlib.redirect_stdout(io.StringIO()):
                code = m.main(['--state-root', str(state), '--run-root', str(root / 'runs-nopack1')])
            self.assertEqual(code, 3)
            self.assertEqual(alert_mock.call_args.args[0]['status'], 'STOPPED')
            self.assertEqual(alert_mock.call_args.args[0]['reason'], 'EPISODE_ALREADY_PUBLISHED')

    def test_jp122_r1_supplement_already_published_skips_ambush_and_batch_receipt(self):
        for slot_name, date, hour, minute in (('fri', '2027-01-08', 8, 5), ('wed', '2027-01-13', 8, 5)):
            with self.subTest(slot=slot_name), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); state = root / 'state'; runs = root / 'runs'
                episode = 'ep88' if slot_name == 'fri' else 'ep89'
                ready1, deliv1, _ = self._pack_fixture(root, episode=episode, date=date, slot=slot_name,
                                                       feed_number=1 if slot_name == 'fri' else None, core_ready=False)
                class Clock(datetime.datetime):
                    @classmethod
                    def now(cls, tz=None):
                        y, mo, d = map(int, date.split('-'))
                        return cls(y, mo, d, hour, minute, tzinfo=datetime.timezone.utc).astimezone(tz)
                def wait_runner(command, **kwargs):
                    if '--supplement' in command:
                        return subprocess.CompletedProcess(command, 3, json.dumps({
                            'status': 'STOPPED', 'episode': episode, 'reason': 'EPISODE_ALREADY_PUBLISHED',
                            'failure_reason': 'EPISODE_ALREADY_PUBLISHED'}), '')
                    return subprocess.CompletedProcess(command, 0, json.dumps(ready1), '')
                fake_job = {'proc': None, 'out_dir': root / 'ambush', 'spawn_error': None}
                with patch.object(m.datetime, 'datetime', Clock), patch.object(m.platform, 'system', return_value='Darwin'), \
                        patch.object(m, 'require_development_host'), patch.object(m.subprocess, 'run', side_effect=wait_runner), \
                        patch.object(m, 'preflight_upload', side_effect=lambda r: r), \
                        patch.object(m, 'api_upload', return_value=deliv1), \
                        patch.object(m, 'verify_upload_receipt', side_effect=lambda r, d: d), \
                        patch.object(m, 'start_ambush_build', return_value=fake_job), \
                        patch.object(m, 'deliver_ambush_batch', side_effect=AssertionError('must not deliver ambush')) as amb, \
                        patch.object(m, 'batch_receipt_after_feed', side_effect=AssertionError('must not run batch receipt')) as br, \
                        patch.object(m, 'run_ambush_1617_refetch', side_effect=AssertionError('must not refetch ambush')) as rf, \
                        contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                    code = m.main(['--state-root', str(state), '--run-root', str(runs)])
                self.assertEqual(code, 0)
                amb.assert_not_called()
                br.assert_not_called()
                rf.assert_not_called()

    def test_jp122_r1_ep87_keeps_base_alert_behavior_and_r5_r6_dedupe_and_copy(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); coord = root / 'coord.md'
            config = root / 'data/production-notify/telegram-channel.json'
            config.parent.mkdir(parents=True)
            config.write_text(json.dumps({'enabled': True, 'env_file': str(root / 'unused')}))
            sent_records = []
            def real_dedupe_runner(command, **kw):
                sent_records.append((command[3], command[-1]))
                command[3] = command[3].replace('sendOpsAlert({',
                    'sendOpsAlert({env:{},transport:async()=>({outcome:"sent"}),')
                return subprocess.run(command, **kw)
            # Item 4: EP87 (2027-01-06) NO_NEW_FILES with brief_missing stays silent like base.
            self.assertIsNone(m.alert_friday_stop({
                'status': 'NO_NEW_FILES', 'date': '2027-01-06', 'slot': 'wed', 'feed_number': 'supplement',
                'brief_missing': True, 'episode': 'ep87',
            }, coordination=coord, notification_root=root, runner=self.fail))
            # Item 5: 2027-01-08 Friday supplement + feed 2 with same brief_missing reason dedupe to 1 notification.
            s_supp = {'status': 'NO_NEW_FILES', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 'supplement',
                      'brief_missing': True, 'first_pack_numbers_ready': True, 'episode': 'ep88'}
            s_f2 = {'status': 'DONE', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 2, 'stage': 'upload',
                    'preparation': {'episode': 'ep88', 'status': 'READY_PARTIAL', 'numbers_ready': True,
                                    'core_gaps': ['ep88/cowork/brief.research.json: missing producer brief']}}
            a1 = m.alert_friday_stop(s_supp, coordination=coord, notification_root=root, runner=real_dedupe_runner)
            a2 = m.alert_friday_stop(s_f2, coordination=coord, notification_root=root, runner=real_dedupe_runner)
            self.assertEqual((a1['notification']['action'], a2['notification']['action']), ('notified', 'deduped'))
            # Adding '今天的數字也還沒送到' is new information, so it sends a second alert.
            s_f2_nonum = {**s_f2, 'preparation': {**s_f2['preparation'], 'numbers_ready': False}}
            a3 = m.alert_friday_stop(s_f2_nonum, coordination=coord, notification_root=root, runner=real_dedupe_runner)
            self.assertEqual(a3['notification']['action'], 'notified')
            # Same cross-round dedupe for brief_withheld.
            w_supp = {'status': 'DONE', 'date': '2027-01-15', 'slot': 'fri', 'feed_number': 'supplement', 'stage': 'upload',
                      'preparation': {'episode': 'ep90', 'status': 'READY_PARTIAL', 'numbers_ready': True,
                                      'brief_withheld': 'SOURCE_REFERENCE_BINDING_MISMATCH: ep90/r.json'}}
            w_f2 = {**w_supp, 'feed_number': 2}
            w1 = m.alert_friday_stop(w_supp, coordination=coord, notification_root=root, runner=real_dedupe_runner)
            w2 = m.alert_friday_stop(w_f2, coordination=coord, notification_root=root, runner=real_dedupe_runner)
            self.assertEqual((w1['notification']['action'], w2['notification']['action']), ('notified', 'deduped'))
            # Item 6: 2027-01-08 deferred-to-second wording & unsent_names omits brief.research.json.
            d_res = m.alert_friday_stop({
                'status': 'STOPPED', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 'supplement',
                'stage': 'prepare', 'reason': 'SUPPLEMENT_DEFERRED_TO_SECOND_FEED', 'episode': 'ep88',
            }, coordination=coord, notification_root=root, runner=real_dedupe_runner)
            self.assertEqual(d_res['reason'], 'SUPPLEMENT_DEFERRED_TO_SECOND_FEED')
            self.assertTrue(sent_records[-1][1].startswith('還缺的原件會在 18:40 那包送。'), sent_records[-1][1])
            self.assertEqual(m.unsent_names({}, {}, 'STOPPED', False, supplement=True, date='2027-01-08')[0], [])
            self.assertEqual(m.unsent_names({}, {}, 'STOPPED', False, supplement=True, date='2027-01-06')[0], ['brief.research.json'])


if __name__ == '__main__': unittest.main()
