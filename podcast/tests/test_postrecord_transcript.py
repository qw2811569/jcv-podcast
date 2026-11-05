"""Exercise the real downloader/build/projection; only expensive ASR is substituted."""
import concurrent.futures
import fcntl
import hashlib
import http.server
import importlib.util
import io
import json
import os
import shlex
from pathlib import Path
import shutil
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock


TOOLS = Path(__file__).resolve().parent.parent / 'tools'
MODULE_PATH = TOOLS / 'run-postrecord-transcript.py'
SPEC = importlib.util.spec_from_file_location('postrecord', MODULE_PATH)
MODULE = importlib.util.module_from_spec(SPEC) if MODULE_PATH.exists() else None
if MODULE:
    SPEC.loader.exec_module(MODULE)


class PostrecordTest(unittest.TestCase):
    def setUp(self):
        self.assertIsNotNone(MODULE, '缺少可恢復的錄後工具')
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / 'podcast'
        self.root.mkdir()
        (self.root / 'tools').symlink_to(TOOLS, target_is_directory=True)
        (self.root / 'vendor').symlink_to(TOOLS.parent / 'vendor', target_is_directory=True)
        (self.root / 'episode-registry.json').write_text(json.dumps({'episodes': {
            'ep99': {'episode': 99, 'air_date': '2026-11-01', 'status': 'published'}}}))
        self.ep = self.root / 'ep99'
        self.ep.mkdir()
        (self.ep / 'ep99-逐字稿.md').write_text('本人已修改，保留原件\n')
        self.audio = b'ID3' + b'recorded audio fixture' * 80
        audio = self.audio

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.send_header('Content-Length', str(len(audio)))
                self.end_headers()
                self.wfile.write(audio)

            def log_message(self, *_args):
                pass

        self.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.url = f'http://127.0.0.1:{self.server.server_port}/ep99.mp3'
        self.settings = {'node': shutil.which('node'), 'python': sys.executable,
            'model': str(self.root / 'local-model'), 'model_files': {},
            'episodes': {'ep99': {'page_id': '12345678-1234-1234-1234-123456789abc',
                'title_prefix': 'EP.99｜'}}, 'max_audio_bytes': 100_000}
        self.calls = 0

    def rss(self, url=None):
        return (f'<rss><channel><item><title>EP.99｜測試節目</title><guid>episode-99</guid>'
            f'<pubDate>Sun, 01 Nov 2026 12:00:00 +0000</pubDate>'
            f'<enclosure url="{url or self.url}"/></item></channel></rss>').encode()

    def asr(self, audio, output, **_kwargs):
        self.calls += 1
        self.assertEqual(audio.read_bytes(), self.audio)
        output.write_text('1\n00:00:00,000 --> 00:00:02,000\n大家好，歡迎收聽韭菜之聲。\n\n'
            '2\n00:00:02,000 --> 00:00:04,000\n營收增加百分之十。\n')

    def run_job(self, **kwargs):
        return MODULE.run_job(self.root, 'ep99', self.settings, rss_bytes=self.rss(),
            transcribe=self.asr, _test_allow_loopback_http=True, **kwargs)

    def test_download_build_projection_preserve_original_and_replay(self):
        result = self.run_job()
        self.assertEqual(result['status'], 'WAITING_APP_NOTION')
        self.assertEqual(self.calls, 1)
        projection = Path(result['handoff']['transcript'])
        self.assertIn('正式上架音檔', projection.read_text())
        self.assertIn('ASR 初稿未聽校', projection.read_text())
        self.assertIn('[00:02] 營收增加百分之十。', projection.read_text())
        self.assertEqual(result['handoff']['page_id'], '12345678-1234-1234-1234-123456789abc')
        self.assertNotIn('--apply', result['handoff']['verify_argv'])
        self.assertEqual((self.ep / 'ep99-逐字稿.md').read_text(), '本人已修改，保留原件\n')
        self.assertFalse((self.ep / 'transcript-authority.json').exists())
        self.assertEqual(self.run_job()['generation'], result['generation'])
        self.assertEqual(self.calls, 1)

    def test_identify_uses_bounded_reads_instead_of_whole_file(self):
        content = b'audio fixture' * 200_000
        class BoundedReader(io.BytesIO):
            def read(reader, size=-1):
                self.assertGreater(size, 0, 'unbounded read')
                self.assertLessEqual(size, 1024 * 1024)
                return super().read(size)
        with mock.patch.object(Path, 'read_bytes', side_effect=AssertionError('whole-file read')), \
                mock.patch.object(Path, 'open', return_value=BoundedReader(content)):
            self.assertEqual(MODULE.identify(Path('audio.mp3')),
                {'sha256': hashlib.sha256(content).hexdigest(), 'bytes': len(content)})

    def test_http_requires_explicit_fixture_flag_and_loopback_host(self):
        output = self.root / 'rejected.mp3'
        for url, flag in ((self.url, False), ('http://example.com/audio.mp3', False),
                ('http://example.com/audio.mp3', True), ('http://127.0.0.1.example.com/a', True),
                ('https://user:password@example.com/audio.mp3', False)):
            with self.subTest(url=url, flag=flag), \
                    mock.patch.object(MODULE.urllib.request, 'build_opener') as opener:
                with self.assertRaisesRegex(ValueError, 'AUDIO_URL_INVALID'):
                    MODULE.download_audio(url, output, 100_000, allow_loopback_http=flag)
                opener.assert_not_called()
                self.assertFalse(output.exists())
        MODULE.download_audio(self.url, output, 100_000, allow_loopback_http=True)
        self.assertEqual(output.read_bytes(), self.audio)

    def test_input_settings_cannot_enable_http_in_production_path(self):
        self.settings['allow_loopback_http'] = True
        self.settings['_test_allow_loopback_http'] = True
        with self.assertRaisesRegex(ValueError, 'AUDIO_URL_INVALID'):
            MODULE.run_job(self.root, 'ep99', self.settings, rss_bytes=self.rss(), transcribe=self.asr)
        self.assertEqual(self.calls, 0)
        with self.assertRaisesRegex(ValueError, 'HTTP_FIXTURE_REQUIRES_TEST_ASR'):
            MODULE.run_job(self.root, 'ep99', self.settings, rss_bytes=self.rss(),
                _test_allow_loopback_http=True)

    def test_https_download_checks_redirect_before_following(self):
        output = self.root / 'secure.mp3'
        request = MODULE.urllib.request.Request('https://example.com/audio.mp3')
        def open_fixture(handler):
            self.assertIsNotNone(handler.redirect_request(request, None, 302, 'Found', {},
                'https://cdn.example.com/audio.mp3'))
            for target in ('http://example.com/audio.mp3', self.url, 'https://user:pass@example.com/a'):
                with self.assertRaisesRegex(ValueError, 'AUDIO_URL_INVALID'):
                    handler.redirect_request(request, None, 302, 'Found', {}, target)
            response = io.BytesIO(self.audio)
            response.headers = {'Content-Length': str(len(self.audio))}
            return mock.Mock(open=mock.Mock(return_value=response))
        with mock.patch.object(MODULE.urllib.request, 'build_opener', side_effect=open_fixture):
            MODULE.download_audio(request.full_url, output, 100_000)
        self.assertEqual(output.read_bytes(), self.audio)

    def test_voice_consumer_uses_configured_python_with_spaces(self):
        marker = self.root / 'python-used.json'
        configured = self.root / 'local venv' / 'configured python'
        configured.parent.mkdir()
        configured.write_text('#!/bin/sh\n' + 'printf used > ' + shlex.quote(str(marker)) + '\n'
            + 'exec ' + shlex.quote(sys.executable) + ' "$@"\n')
        configured.chmod(0o700)
        self.settings['python'] = str(configured)
        result = self.run_job()
        self.assertEqual(result['status'], 'WAITING_APP_NOTION')
        self.assertEqual(marker.read_text(), 'used')

    def test_source_change_does_not_reset_budget_or_replace_generation(self):
        first = self.run_job()
        self.settings['episodes']['ep99']['page_id'] = '12345678-1234-1234-1234-123456789abd'
        with self.assertRaisesRegex(ValueError, 'SOURCE_CHANGED'):
            self.run_job()
        self.assertTrue(Path(first['handoff']['transcript']).exists())
        self.assertEqual(self.calls, 1)

    def test_edited_generated_output_is_preserved_and_blocks_replay(self):
        first = self.run_job()
        target = Path(first['handoff']['transcript'])
        target.write_text('本人修訂')
        with self.assertRaisesRegex(ValueError, 'OUTPUT_CHANGED'):
            self.run_job()
        self.assertEqual(target.read_text(), '本人修訂')

    def test_asr_failure_resumes_download_and_exhausts_after_three_attempts(self):
        def fail(*_args, **_kwargs):
            raise RuntimeError('ASR unavailable')
        for attempt in range(3):
            with self.assertRaisesRegex(RuntimeError, 'ASR unavailable'):
                MODULE.run_job(self.root, 'ep99', self.settings, rss_bytes=self.rss(), transcribe=fail, _test_allow_loopback_http=True)
        with self.assertRaisesRegex(ValueError, 'RETRY_EXHAUSTED'):
            self.run_job()
        self.assertEqual(self.calls, 0)

    def test_failed_asr_resumes_without_another_download(self):
        def fail(*_args, **_kwargs):
            raise RuntimeError('temporary failure')
        with self.assertRaises(RuntimeError):
            MODULE.run_job(self.root, 'ep99', self.settings, rss_bytes=self.rss(), transcribe=fail, _test_allow_loopback_http=True)
        self.server.shutdown()
        self.assertEqual(self.run_job()['status'], 'WAITING_APP_NOTION')
        self.assertEqual(self.calls, 1)

    def test_same_episode_lock_refuses_second_writer(self):
        held = threading.Event()
        release = threading.Event()
        def asr(*args, **kwargs):
            held.set()
            release.wait(10)
            self.asr(*args, **kwargs)
        with concurrent.futures.ThreadPoolExecutor() as pool:
            future = pool.submit(MODULE.run_job, self.root, 'ep99', self.settings,
                rss_bytes=self.rss(), transcribe=asr, _test_allow_loopback_http=True)
            try:
                self.assertTrue(held.wait(5))
                self.assertEqual(self.run_job()['status'], 'POSTRECORD_BUSY')
            finally:
                release.set()
            self.assertEqual(future.result()['status'], 'WAITING_APP_NOTION')

    def test_oversized_audio_never_runs_asr(self):
        self.settings['max_audio_bytes'] = 100
        with self.assertRaisesRegex(ValueError, 'AUDIO_TOO_LARGE'):
            self.run_job()
        self.assertEqual(self.calls, 0)

    def test_other_episode_rss_is_not_accepted(self):
        with self.assertRaises(ValueError):
            MODULE.run_job(self.root, 'ep99', self.settings,
                rss_bytes=self.rss().replace(b'EP.99', b'EP.98'), transcribe=self.asr, _test_allow_loopback_http=True)
        self.assertFalse((self.root / 'data/postrecord-jobs/ep99/state.json').exists())

    def test_runtime_refuses_development_host_before_any_job_write(self):
        repo = self.root.parent
        (repo / '.podcast-local.json').write_text(json.dumps({
            'mode': 'production-vm', 'writerHost': 'jcv-dev', 'recordingNotionWriter': 'claude-app'}))
        with self.assertRaisesRegex(ValueError, 'WRITER_HOST_MISMATCH'):
            MODULE.verify_runtime(repo, hostname='jcv-code-dev', env={})
        self.assertFalse((self.root / 'data').exists())

    def test_source_drift_during_asr_stops_before_build(self):
        def edit_source(*args, **kwargs):
            self.asr(*args, **kwargs)
            (self.ep / 'recording-corrections.md').write_text('本人新增校正')
        with self.assertRaisesRegex(ValueError, 'SOURCE_CHANGED'):
            MODULE.run_job(self.root, 'ep99', self.settings, rss_bytes=self.rss(), transcribe=edit_source, _test_allow_loopback_http=True)
        self.assertEqual((self.ep / 'recording-corrections.md').read_text(), '本人新增校正')
        self.assertFalse(list((self.root / 'data').rglob('ep99-逐字稿.notion.md')))

    def test_interrupted_attempt_requires_explicit_resume_and_retains_old_outputs(self):
        first = self.run_job()
        state_path = self.root / 'data/postrecord-jobs/ep99/state.json'
        state = json.loads(state_path.read_bytes())
        state['stages']['build']['status'] = 'running'
        state_path.write_text(json.dumps(state))
        with self.assertRaisesRegex(ValueError, 'INTERRUPTED'):
            self.run_job()
        resumed = self.run_job(resume_interrupted=True)
        self.assertIn('build-2', resumed['handoff']['transcript'])
        self.assertTrue(Path(first['handoff']['transcript']).is_file())
        self.assertEqual(self.calls, 1)

    def test_notion_readback_requires_fresh_same_page_and_exact_bytes(self):
        self.settings['notion_config'] = str(self.root / 'notion-config.toml')
        initial = self.run_job()
        summary = {'live_state': 'synced', 'page_id': initial['handoff']['page_id'],
            'canonical_sha256': initial['handoff']['sha256'], 'prefix_sha256': 'a' * 64}
        def observe(argv, directory, log, lock_fd, **kwargs):
            self.assertNotIn('--apply', argv)
            target = Path(argv[argv.index('--out-dir') + 1])
            (target / 'notion-append-only-check-summary.json').write_text(json.dumps(summary))
        with mock.patch.object(MODULE, 'run_command', side_effect=observe):
            result = self.run_job(verify_notion=True)
            self.assertEqual(result['status'], 'NOTION_READBACK_VERIFIED')
            self.assertEqual(result['readback']['page_id'], initial['handoff']['page_id'])
            summary['canonical_sha256'] = 'b' * 64
            self.assertEqual(self.run_job(verify_notion=True)['status'], 'WAITING_APP_NOTION')

    def test_pinned_runtime_requires_new_worker_and_model_bytes(self):
        repo = Path(self.temp.name) / 'runtime'
        model = repo / 'local-model'
        model.mkdir(parents=True)
        model_files = {}
        for name in ('config.json', 'tokenizer.json', 'model.bin'):
            (model / name).write_bytes(b'model fixture')
            model_files[name] = hashlib.sha256(b'model fixture').hexdigest()
        self.settings.update(model=str(model), model_files=model_files, notion_config=str(repo / 'notion.toml'))
        self.settings['enabled'] = True
        (repo / 'notion.toml').write_text('fixture')
        config = {'mode': 'production-vm', 'writerHost': 'jcv-dev',
            'recordingNotionWriter': 'claude-app', 'postrecord': self.settings}
        (repo / '.podcast-local.json').write_text(json.dumps(config))
        pins = []
        for name in MODULE.REQUIRED_SOURCES:
            file = repo / 'podcast' / name
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(b'source fixture')
            pins.append({'path': 'podcast/' + name, 'sha256': hashlib.sha256(b'source fixture').hexdigest()})
        manifest = repo / 'deploy/vm-runtime-manifest.json'
        manifest.parent.mkdir()
        manifest.write_text(json.dumps({'schema': 'podcast-vm-runtime/v1', 'files': pins}))
        env = {'PODCAST_VM_CONFIG_SHA256': hashlib.sha256((repo / '.podcast-local.json').read_bytes()).hexdigest(),
            'PODCAST_VM_MANIFEST_SHA256': hashlib.sha256(manifest.read_bytes()).hexdigest()}
        original_read = Path.read_bytes
        def forbid_source_and_model_read(path):
            if path != manifest and path != repo / '.podcast-local.json':
                raise AssertionError('whole-file source/model read: ' + str(path))
            return original_read(path)
        with mock.patch.object(Path, 'read_bytes', forbid_source_and_model_read):
            self.assertEqual(MODULE.verify_runtime(repo, hostname='jcv-dev', env=env)['model'], str(model))
        for required in ('tools/render-shorts.mjs', 'tools/voice-lexicon-candidates.py'):
            with self.subTest(required=required):
                manifest.write_text(json.dumps({'schema': 'podcast-vm-runtime/v1',
                    'files': [p for p in pins if p['path'] != 'podcast/' + required]}))
                env['PODCAST_VM_MANIFEST_SHA256'] = hashlib.sha256(manifest.read_bytes()).hexdigest()
                with self.assertRaisesRegex(ValueError, 'POSTRECORD_SOURCE_PINS_REQUIRED'):
                    MODULE.verify_runtime(repo, hostname='jcv-dev', env=env)
        manifest.write_text(json.dumps({'schema': 'podcast-vm-runtime/v1', 'files': pins}))
        env['PODCAST_VM_MANIFEST_SHA256'] = hashlib.sha256(manifest.read_bytes()).hexdigest()
        (model / 'model.bin').write_bytes(b'foreign weights')
        with self.assertRaisesRegex(ValueError, 'LOCAL_MODEL_PIN_MISMATCH'):
            MODULE.verify_runtime(repo, hostname='jcv-dev', env=env)
        (model / 'model.bin').write_bytes(b'model fixture')
        manifest.write_text(json.dumps({'schema': 'podcast-vm-runtime/v1', 'files': pins[1:]}))
        env['PODCAST_VM_MANIFEST_SHA256'] = hashlib.sha256(manifest.read_bytes()).hexdigest()
        with self.assertRaisesRegex(ValueError, 'POSTRECORD_SOURCE_PINS_REQUIRED'):
            MODULE.verify_runtime(repo, hostname='jcv-dev', env=env)

    def test_crash_at_attempt_mkdir_can_resume_without_reusing_directory(self):
        original = Path.mkdir
        def interrupt_after_mkdir(path, *args, **kwargs):
            result = original(path, *args, **kwargs)
            if path.name == 'asr-1':
                raise KeyboardInterrupt('injected controller death')
            return result
        with mock.patch.object(Path, 'mkdir', interrupt_after_mkdir):
            with self.assertRaises(KeyboardInterrupt):
                self.run_job()
        with self.assertRaisesRegex(ValueError, 'INTERRUPTED'):
            self.run_job()
        result = self.run_job(resume_interrupted=True)
        self.assertEqual(result['stages']['asr']['attempts'], 2)
        self.assertTrue(list((self.root / 'data').rglob('asr-1')))
        self.assertEqual(result['status'], 'WAITING_APP_NOTION')

    def tick_after_hold(self, reason):
        first = self.run_job()
        state_path = self.root / 'data/postrecord-jobs/ep99/state.json'
        state = json.loads(state_path.read_bytes())
        state['status'] = 'RETRY_WAIT'
        if reason == 'SOURCE_CHANGED':
            (self.ep / 'recording-corrections.md').write_text('本人新增')
        elif reason == 'OUTPUT_CHANGED':
            Path(first['handoff']['transcript']).write_text('本人修訂')
        else:
            state['stages']['build']['status'] = 'running'
        state_path.write_text(json.dumps(state))
        registry = json.loads((self.root / 'episode-registry.json').read_bytes())
        registry['episodes']['ep100'] = {'episode': 100, 'air_date': '2026-11-01', 'status': 'published'}
        (self.root / 'episode-registry.json').write_text(json.dumps(registry))
        (self.root / 'ep100').mkdir()
        self.settings['episodes']['ep100'] = {'page_id': '12345678-1234-1234-1234-123456789abd', 'title_prefix': 'EP.100｜'}
        # Adding another configured episode must not change an existing job's binding.
        feed = self.rss().replace(b'</channel>', self.rss().split(b'<channel>')[1].split(b'</channel>')[0].replace(b'EP.99', b'EP.100') + b'</channel>')
        result = MODULE.run_tick(self.root, self.settings, feed, transcribe=self.asr, _test_allow_loopback_http=True)
        self.assertEqual(result[-1]['episode'], 'ep100')
        self.assertEqual(result[-1]['status'], 'WAITING_APP_NOTION')
        held = json.loads(state_path.read_bytes())
        self.assertEqual(held['status'], 'BLOCKED')
        self.assertEqual(held['hold_reason'], reason)
        self.assertEqual(held['generation'], first['generation'])

    def test_tick_source_hold_does_not_starve_next_episode(self):
        self.tick_after_hold('SOURCE_CHANGED')

    def test_tick_output_hold_does_not_starve_next_episode(self):
        self.tick_after_hold('OUTPUT_CHANGED')

    def test_tick_interrupted_hold_does_not_starve_next_episode(self):
        self.tick_after_hold('INTERRUPTED')

    def test_stale_notion_summary_cannot_satisfy_a_new_verification(self):
        self.settings['notion_config'] = str(self.root / 'notion.toml')
        initial = self.run_job()
        directories = []
        def observe(argv, directory, log, lock_fd, **kwargs):
            target = Path(argv[argv.index('--out-dir') + 1])
            directories.append(target)
            if len(directories) == 1:
                (target / 'notion-append-only-check-summary.json').write_text(json.dumps({
                    'live_state': 'synced', 'page_id': initial['handoff']['page_id'],
                    'canonical_sha256': initial['handoff']['sha256'], 'prefix_sha256': 'a' * 64}))
        with mock.patch.object(MODULE, 'run_command', side_effect=observe):
            self.assertEqual(self.run_job(verify_notion=True)['status'], 'NOTION_READBACK_VERIFIED')
            with self.assertRaises(FileNotFoundError):
                self.run_job(verify_notion=True)
        self.assertNotEqual(directories[0], directories[1])

    def test_native_child_exec_chain_keeps_lock_after_controller_closes_fd(self):
        lock = self.root / 'child.lock'
        ready, release = self.root / 'child.ready', self.root / 'child.release'
        fd = os.open(lock, os.O_RDWR | os.O_CREAT, 0o600)
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        inner = ('from pathlib import Path; import time; '
            f'Path({str(ready)!r}).touch(); deadline=time.monotonic()+5\n'
            f'while not Path({str(release)!r}).exists() and time.monotonic()<deadline: time.sleep(.02)')
        script = f'import os,sys; os.execv(sys.executable,[sys.executable,"-c",{inner!r}])'
        with concurrent.futures.ThreadPoolExecutor() as pool:
            future = pool.submit(MODULE.run_command, [sys.executable, '-c', script],
                self.root, self.root / 'child.log', fd, timeout=8)
            try:
                deadline = time.monotonic() + 5
                while not ready.exists() and time.monotonic() < deadline:
                    time.sleep(.02)
                self.assertTrue(ready.exists())
                os.close(fd)
                fd = None
                with lock.open('r') as challenger:
                    with self.assertRaises(BlockingIOError):
                        fcntl.flock(challenger.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            finally:
                release.touch()
                if fd is not None:
                    os.close(fd)
            future.result(timeout=8)
        with lock.open('r') as challenger:
            fcntl.flock(challenger.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)


if __name__ == '__main__':
    unittest.main()
