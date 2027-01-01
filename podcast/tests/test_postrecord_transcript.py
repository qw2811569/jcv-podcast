"""Exercise the real downloader/build/projection; only expensive ASR is substituted."""
import concurrent.futures
from datetime import datetime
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
# 週一 10:00。不固定時間的話，週三、週五 13:00–22:00（錄音時段不做逐字稿）跑測試一定紅。
QUIET_NOW = datetime.fromisoformat('2026-11-09T10:00:00+08:00')
REAL_COMMAND = MODULE.run_command
REAL_RESOLVE = MODULE.resolve_page
REAL_INSPECT = MODULE.inspect_tail if MODULE and hasattr(MODULE, 'inspect_tail') else None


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
            'first_auto_episode': 70, 'backfill': ['ep66', 'ep69'],
            'notion_append_enabled': True, 'notion_config': str(self.root / 'notion.toml'), 'max_audio_bytes': 100_000}
        self.calls = 0
        self.binding = {'page_id': '12345678-1234-1234-1234-123456789abc', 'title_prefix': 'EP.99｜',
            'database_id': '2f241c31-5276-80b9-aacb-dec0a438b0a8'}
        def resolve(_root, ep, _settings, _fd, **_kwargs):
            return {**self.binding, 'title_prefix': f'EP.{ep[2:]}｜'}
        resolver = mock.patch.object(MODULE, 'resolve_page', side_effect=resolve)
        resolver.start(); self.addCleanup(resolver.stop)
        self.tail_state = 'none'
        self.tail_calls = []
        def tail(_root, binding, _settings, _fd, directory):
            self.tail_calls.append(binding['page_id'])
            return {'page_id': binding['page_id'], 'state': self.tail_state,
                'transcript_headings': [], 'error_lines': 0, 'total_blocks': 3}
        tailer = mock.patch.object(MODULE, 'inspect_tail', side_effect=tail)
        tailer.start(); self.addCleanup(tailer.stop)
        self.page_notes = []
        def error_line(root, settings, episode, **_kwargs):
            return MODULE.ensure_page_error_line(root, settings, episode,
                writer=lambda binding, message: self.page_notes.append((binding['page_id'], message)) or {'ok': True})
        self.error_line = error_line
        self.notion_synced = False
        self.notion_calls = []
        command = MODULE.run_command
        def boundary(argv, directory, log, lock_fd, **kwargs):
            if not any(str(a).endswith('sync-transcript-to-notion.mjs') for a in argv):
                return command(argv, directory, log, lock_fd, **kwargs)
            self.notion_calls.append(argv)
            target = Path(argv[argv.index('--out-dir') + 1])
            snapshot = Path(argv[argv.index('--prefix-snapshot') + 1])
            if not snapshot.exists(): snapshot.write_text('prefix fixture')
            if '--apply' in argv:
                self.assertEqual(argv[argv.index('--expect-prefix-snapshot-sha256') + 1], MODULE.identify(snapshot)['sha256'])
                self.notion_synced = True
            transcript = Path(argv[argv.index('--transcript') + 1])
            summary = {'live_state': 'synced' if self.notion_synced else 'append', 'page_id': self.binding['page_id'],
                'canonical_sha256': MODULE.identify(transcript)['sha256'], 'prefix_sha256': 'a' * 64,
                'prefix_snapshot_sha256': MODULE.identify(snapshot)['sha256']}
            (target / 'notion-append-only-check-summary.json').write_text(json.dumps(summary))
        self.boundary = boundary
        patch = mock.patch.object(MODULE, 'run_command', side_effect=boundary)
        patch.start(); self.addCleanup(patch.stop)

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
        self.assertEqual(result['status'], 'NOTION_READBACK_VERIFIED')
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

    def test_real_runner_resolver_append_and_readback_with_fake_notion_api(self):
        # Run the actual Node boundaries and shared client. Only fetch is a test double.
        live = self.root / 'fake-notion.json'
        live.write_text(json.dumps({'blocks': [], 'calls': []}))
        preload = self.root / 'fake-fetch.mjs'
        preload.write_text("import fs from 'node:fs';\nconst file=" + json.dumps(str(live)) + ";\n" + r"""
const pageId='12345678-1234-1234-1234-123456789abc';
const database='2f241c31-5276-80b9-aacb-dec0a438b0a8';
const page={id:pageId,parent:{type:'database_id',database_id:database},properties:{Name:{type:'title',title:[{plain_text:'EP.99｜原頁標題不同於 RSS'}]}}};
globalThis.fetch=async(input,init={})=>{
 const url=new URL(input),method=init.method||'GET',body=init.body?JSON.parse(init.body):null;
 if(url.origin!=='https://api.notion.com')throw Error('Unexpected host; network is forbidden');
 const state=JSON.parse(fs.readFileSync(file));state.calls.push({method,path:url.pathname});let payload;
 if(method==='GET'&&url.pathname==='/v1/databases/'+database)payload={properties:{Name:{type:'title'}}};
 else if(method==='POST'&&url.pathname==='/v1/databases/'+database+'/query')payload={results:[page],has_more:false};
 else if(method==='GET'&&url.pathname==='/v1/pages/'+pageId)payload=page;
 else if(method==='GET'&&url.pathname==='/v1/blocks/'+pageId+'/children')payload={results:state.blocks,has_more:false};
 else if(method==='PATCH'&&url.pathname==='/v1/blocks/'+pageId+'/children'){
  const created=body.children.map((b,i)=>({...b,id:'created-'+state.blocks.length+'-'+i,has_children:false}));
  state.blocks.push(...created);payload={results:created};
 }else throw Error('Unexpected request; no real network permitted');
 fs.writeFileSync(file,JSON.stringify(state));return new Response(JSON.stringify(payload),{status:200});
};
""")
        node = self.root / 'node-boundary'
        node.write_text('#!/bin/sh\nexec ' + shlex.quote(shutil.which('node')) + ' --import ' + shlex.quote(str(preload)) + ' "$@"\n')
        node.chmod(0o700)
        self.settings['node'] = str(node)
        Path(self.settings['notion_config']).write_text('[mcp_servers.notion.env]\nOPENAPI_MCP_HEADERS = \'{"Authorization":"Bearer SYNTHETIC_TEST_ONLY"}\'\n')
        def actual_command(argv,directory,log,fd,**kwargs):
            try: return REAL_COMMAND(argv,directory,log,fd,**kwargs)
            except Exception:
                self.fail(log.read_text()[-4000:])
        with mock.patch.object(MODULE,'resolve_page',side_effect=REAL_RESOLVE), mock.patch.object(MODULE,'inspect_tail',side_effect=REAL_INSPECT), mock.patch.object(MODULE,'run_command',side_effect=actual_command):
            def complete_asr(audio,output,**kwargs):
                self.asr(audio,output,**kwargs)
                with output.open('a') as stream:
                    for i in range(2,12):
                        stream.write(f'\n{i+1}\n00:00:{i*2:02d},000 --> 00:00:{i*2+2:02d},000\n第{i}句完整原話。\n')
            first=MODULE.run_job(self.root,'ep99',self.settings,rss_bytes=self.rss(),
                transcribe=complete_asr,_test_allow_loopback_http=True)
            self.assertEqual(first['status'],'NOTION_READBACK_VERIFIED')
            summary=Path(first['readback']['summary_path'])
            self.assertEqual(json.loads(summary.read_bytes())['live_state'],'synced')
            self.assertEqual(json.loads(summary.read_bytes())['timecode_validation']['narrationLines'],12)
            timed=Path(first['handoff']['verify_argv'][first['handoff']['verify_argv'].index('--source-transcript')+1])
            audit=json.loads((timed.parent/'source-narration-audit.json').read_bytes())
            self.assertEqual(len(audit['kept_line_numbers']),12)
            self.assertTrue(audit['all_narration_preserved_exactly'])
            calls=json.loads(live.read_bytes())['calls']
            self.assertEqual(sum(c['method']=='PATCH' for c in calls),1)
            self.assertTrue(any(c['path'].endswith('/query') for c in calls))
            self.run_job()
            self.assertEqual(json.loads(live.read_bytes())['calls'],calls)
        self.assertEqual(self.calls,1)
        self.assertEqual((self.ep/'ep99-逐字稿.md').read_text(),'本人已修改，保留原件\n')

    # --- JP-58：未校對稿直接放並標明、既有逐字稿保留、失敗回寫一行 ---
    def test_jp58_projection_heading_starts_with_unproofread_label(self):
        result = self.run_job()
        first = Path(result['handoff']['transcript']).read_text().splitlines()[0]
        self.assertTrue(first.startswith('# 逐字稿（未校對 · 正式上架音檔，非錄音母帶'), first)
        self.assertEqual(result['handoff']['review_status'], 'asr_draft')

    def test_jp58_existing_transcript_without_label_is_kept_before_download(self):
        self.tail_state = 'existing'
        result = self.run_job()
        self.assertEqual(result['status'], 'EXISTING_TRANSCRIPT_KEPT')
        self.assertEqual((self.calls, self.notion_calls), (0, []))
        self.assertFalse(any(p.name.startswith('download') for p in (self.root / 'data/postrecord-jobs/ep99').rglob('*')))
        self.assertEqual(self.run_job()['status'], 'EXISTING_TRANSCRIPT_KEPT')
        self.assertEqual(len(self.tail_calls), 1, 'a kept episode never re-reads Notion or re-runs ASR')
        notifier = mock.Mock()
        from datetime import datetime
        out = MODULE.run_tick(self.root, self.settings, self.rss(), notifier=notifier,
            now=datetime.fromisoformat('2026-11-20T00:00:00+00:00'), error_line=self.error_line)
        self.assertEqual(notifier.call_count, 0, 'kept: no OVERDUE, no BLOCKED, no success message')
        self.assertEqual(out, [{'status': 'NO_DUE_POSTRECORD_JOB'}])

    def test_jp58_unproofread_from_another_run_is_kept_but_local_partial_job_resumes(self):
        self.tail_state = 'unproofread'
        self.assertEqual(self.run_job()['status'], 'EXISTING_TRANSCRIPT_KEPT')
        self.assertEqual(self.calls, 0)
        # Same tree, a job that already started stages: never hidden by the tail check.
        job = self.root / 'data/postrecord-jobs/ep99'
        shutil.rmtree(job)
        self.tail_state = 'none'
        def lose(argv, *args, **kwargs):
            value = self.boundary(argv, *args, **kwargs)
            if '--apply' in argv:
                raise RuntimeError('response lost')
            return value
        with mock.patch.object(MODULE, 'run_command', side_effect=lose):
            with self.assertRaises(RuntimeError): self.run_job()
        self.tail_state = 'unproofread'
        self.assertEqual(self.run_job()['status'], 'NOTION_READBACK_VERIFIED')
        self.assertEqual(self.calls, 1)

    def test_jp58_existing_transcript_appearing_during_asr_is_kept_without_apply(self):
        def existing(argv, *args, **kwargs):
            self.boundary(argv, *args, **kwargs)
            if any(str(a).endswith('sync-transcript-to-notion.mjs') for a in argv):
                target = Path(argv[argv.index('--out-dir') + 1]) / 'notion-append-only-check-summary.json'
                summary = json.loads(target.read_bytes()); summary['live_state'] = 'existing'
                target.write_text(json.dumps(summary))
        with mock.patch.object(MODULE, 'run_command', side_effect=existing):
            result = self.run_job()
        self.assertEqual(result['status'], 'EXISTING_TRANSCRIPT_KEPT')
        self.assertFalse(any('--apply' in argv for argv in self.notion_calls))
        self.assertEqual(len(self.notion_calls), 1)

    def test_jp58_held_job_writes_exactly_one_page_line_with_provider_message(self):
        provider = 'GET /pages/abc -> HTTP 401: API token is invalid. Authorization: Bearer ntn_SYNTHETIC123456'
        def fail(argv, directory, log, lock_fd, **kwargs):
            if any(str(a).endswith('sync-transcript-to-notion.mjs') for a in argv):
                with log.open('a') as stream: stream.write('auth_source=x\nERROR: ' + provider + '\n')
                error = RuntimeError('COMMAND_FAILED:node'); error.raw = MODULE.mask_secrets(provider); raise error
            return self.boundary(argv, directory, log, lock_fd, **kwargs)
        with mock.patch.object(MODULE, 'run_command', side_effect=fail):
            for _ in range(3):
                with self.assertRaises(RuntimeError): self.run_job()
        self.assertEqual(self.page_notes, [], 'no page note while retries remain')
        notifier = mock.Mock()
        for _ in range(2):
            MODULE.run_tick(self.root, self.settings, self.rss(), now=QUIET_NOW, notifier=notifier, error_line=self.error_line)
        self.assertEqual(len(self.page_notes), 1, 'one line, never repeated by later ticks')
        page, message = self.page_notes[0]
        self.assertEqual(page, self.binding['page_id'])
        self.assertIn('HTTP 401: API token is invalid.', message)
        self.assertNotIn('ntn_SYNTHETIC123456', message)
        receipt = json.loads((self.root / 'data/postrecord-jobs/ep99/page-error-line.json').read_bytes())
        self.assertEqual(receipt['status'], 'WRITTEN')
        admission = json.loads((self.root / 'data/postrecord-jobs/ep99/admission.json').read_bytes())
        state = json.loads((self.root / 'data/postrecord-jobs/ep99/state.json').read_bytes())
        self.assertEqual(state['stages']['notion']['attempts'], 3, 'attempt budget is never reset')
        self.assertEqual(state['status'], 'BLOCKED')

    def test_jp58_real_run_command_keeps_last_provider_error_line_masked(self):
        log = self.root / 'raw.log'
        script = self.root / 'fail.mjs'
        script.write_text("console.log('auth_source=x');console.error('ERROR: PATCH /blocks/x/children -> HTTP 403: Insufficient permissions token=SYNTH_abc');process.exit(1)\n")
        fd = os.open(self.root / 'lock', os.O_RDWR | os.O_CREAT)
        try:
            with self.assertRaises(RuntimeError) as caught:
                REAL_COMMAND([shutil.which('node'), str(script)], self.root, log, fd)
        finally:
            os.close(fd)
        self.assertEqual(caught.exception.raw, 'PATCH /blocks/x/children -> HTTP 403: Insufficient permissions token=[遮蔽]')

    def test_jp58_page_line_failure_stays_local_and_is_not_retried(self):
        def fail(argv, *args, **kwargs):
            if any(str(a).endswith('sync-transcript-to-notion.mjs') for a in argv):
                raise ValueError('APPEND_DIFFERENT_TRANSCRIPT')
            return self.boundary(argv, *args, **kwargs)
        with mock.patch.object(MODULE, 'run_command', side_effect=fail):
            with self.assertRaises(ValueError): self.run_job()
        attempts = []
        def broken(binding, message):
            attempts.append(message); return {'ok': False, 'error': 'POST /v1 -> HTTP 503: Service Unavailable'}
        stderr = io.StringIO()
        with mock.patch('sys.stderr', stderr):
            first = MODULE.ensure_page_error_line(self.root, self.settings, 'ep99', writer=broken)
            second = MODULE.ensure_page_error_line(self.root, self.settings, 'ep99', writer=broken)
        self.assertEqual(first['status'], 'FAILED')
        self.assertEqual(second['status'], 'FAILED')
        self.assertEqual(len(attempts), 1)
        self.assertIn('POSTRECORD_ERROR_LINE_FAILED:ep99', stderr.getvalue())
        self.assertIn('APPEND_DIFFERENT_TRANSCRIPT', attempts[0])

    def test_jp58_no_page_held_job_records_receipt_without_writing(self):
        MODULE.resolve_page.side_effect = ValueError('POSTRECORD_PAGE_MATCHES_0')
        with self.assertRaises(ValueError): self.run_job()
        calls = []
        stderr = io.StringIO()
        with mock.patch('sys.stderr', stderr):
            record = MODULE.ensure_page_error_line(self.root, self.settings, 'ep99',
                writer=lambda b, m: calls.append(m) or {'ok': True})
        self.assertEqual((record['status'], calls), ('NO_PAGE', []))
        self.assertIn('POSTRECORD_PAGE_MATCHES_0', record['error'])
        self.assertIn('POSTRECORD_ERROR_LINE_NO_PAGE:ep99', stderr.getvalue())

    def test_jp58_dry_run_reads_only_and_reports_plan(self):
        for tail, plan in (('none', 'download-asr-append'), ('existing', 'keep-existing'), ('unproofread', 'keep-existing')):
            self.tail_state = tail
            report = MODULE.dry_run(self.root, 'ep99', self.settings, self.rss())
            self.assertEqual((report['plan'], report['tail_state'], report['notion_writes']), (plan, tail, 0))
        self.assertFalse((self.root / 'data/postrecord-jobs').exists(), 'dry-run creates no job state')
        self.assertEqual((self.calls, self.notion_calls), (0, []))

    def test_jp58_tail_read_failures_count_and_end_with_one_note_even_after_retry_wait(self):
        def asr_fail(audio, output, **_kwargs):
            raise RuntimeError('asr crashed')
        with self.assertRaises(RuntimeError):
            MODULE.run_job(self.root, 'ep99', self.settings, rss_bytes=self.rss(), transcribe=asr_fail, _test_allow_loopback_http=True)
        state = json.loads((self.root / 'data/postrecord-jobs/ep99/state.json').read_bytes())
        self.assertEqual(state['status'], 'RETRY_WAIT')
        provider = 'GET /blocks/x/children -> HTTP 502: Bad Gateway'
        def tail_fail(*_args):
            error = RuntimeError('COMMAND_FAILED:node'); error.raw = provider; raise error
        notifier = mock.Mock()
        with mock.patch.object(MODULE, 'inspect_tail', side_effect=tail_fail):
            for _ in range(4):
                MODULE.run_tick(self.root, self.settings, self.rss(), now=QUIET_NOW, notifier=notifier, error_line=self.error_line,
                    transcribe=self.asr, _test_allow_loopback_http=True)
        admission = json.loads((self.root / 'data/postrecord-jobs/ep99/admission.json').read_bytes())
        self.assertEqual((admission['status'], admission['attempts']), ('BLOCKED', 3))
        self.assertEqual(self.page_notes, [(self.binding['page_id'], provider)])
        with self.assertRaisesRegex(ValueError, 'POSTRECORD_HELD'): self.run_job()

    def test_jp58_unknown_transcript_heading_blocks_first_time_with_note(self):
        self.tail_state = 'unknown'
        with self.assertRaisesRegex(ValueError, 'POSTRECORD_TAIL_UNKNOWN_TRANSCRIPT_HEADING'): self.run_job()
        admission = json.loads((self.root / 'data/postrecord-jobs/ep99/admission.json').read_bytes())
        self.assertEqual((admission['status'], admission['hold_reason'], admission['attempts']), ('BLOCKED', 'TAIL_UNKNOWN_TRANSCRIPT', 1))
        MODULE.run_tick(self.root, self.settings, self.rss(), now=QUIET_NOW, notifier=mock.Mock(), error_line=self.error_line)
        self.assertEqual(len(self.page_notes), 1)
        self.assertIn('POSTRECORD_TAIL_UNKNOWN_TRANSCRIPT_HEADING', self.page_notes[0][1])
        self.assertEqual(self.calls, 0)

    def test_jp58_resumable_hold_never_gets_a_page_note(self):
        job = self.root / 'data/postrecord-jobs/ep99'
        job.mkdir(parents=True)
        for reason in MODULE.RESUMABLE_HOLDS:
            (job / 'state.json').write_text(json.dumps({'status': 'BLOCKED', 'hold_reason': reason,
                'inputs': {'page': self.binding}, 'last_error_raw': 'HTTP 503 earlier'}))
            self.assertIsNone(self.error_line(self.root, self.settings, 'ep99'))
        self.assertEqual(self.page_notes, [])
        self.assertFalse((job / 'page-error-line.json').exists())

    def test_jp58_hold_outside_a_stage_writes_its_own_reason_not_a_stale_provider_message(self):
        self.run_job()
        state_file = self.root / 'data/postrecord-jobs/ep99/state.json'
        state = json.loads(state_file.read_bytes()); state['status'] = 'running'
        state['last_error_raw'] = 'HTTP 503 from an older attempt'; state_file.write_text(json.dumps(state))
        (self.ep / 'speakers.json').write_text('{}')
        with self.assertRaisesRegex(ValueError, 'SOURCE_CHANGED'): self.run_job()
        self.error_line(self.root, self.settings, 'ep99')
        self.assertEqual(self.page_notes, [(self.binding['page_id'], 'SOURCE_CHANGED')])

    def test_jp58_proofread_appearing_between_check_and_apply_is_kept(self):
        def kept(argv, *args, **kwargs):
            if '--apply' in argv:
                raise ValueError('APPEND_EXISTING_TRANSCRIPT_KEPT')
            return self.boundary(argv, *args, **kwargs)
        with mock.patch.object(MODULE, 'run_command', side_effect=kept):
            self.assertEqual(self.run_job()['status'], 'EXISTING_TRANSCRIPT_KEPT')
        self.error_line(self.root, self.settings, 'ep99')
        self.assertEqual(self.page_notes, [])

    def test_jp58_tick_notifies_once_when_it_keeps_an_existing_transcript(self):
        self.tail_state = 'existing'
        notified = []
        notify = lambda _r, _s, episode, status, reason='': notified.append((episode, status))
        from datetime import datetime
        for _ in range(2):
            MODULE.run_tick(self.root, self.settings, self.rss(), notifier=notify, error_line=self.error_line,
                now=datetime.fromisoformat('2026-11-01T13:00:00+00:00'))
        self.assertEqual(notified, [('ep99', 'EXISTING_TRANSCRIPT_KEPT')])

    def test_jp58_real_boundary_writes_the_page_note_through_fake_notion(self):
        live = self.root / 'note-notion.json'
        live.write_text(json.dumps({'blocks': [{'object': 'block', 'id': 'script', 'type': 'paragraph', 'has_children': False,
            'paragraph': {'rich_text': [{'type': 'text', 'text': {'content': '口播稿'}, 'plain_text': '口播稿'}]}}], 'calls': []}))
        preload = self.root / 'note-fetch.mjs'
        preload.write_text("import fs from 'node:fs';\nconst file=" + json.dumps(str(live)) + ";\n" + r"""
const pageId='12345678-1234-1234-1234-123456789abc';
globalThis.fetch=async(input,init={})=>{
 const url=new URL(input),method=init.method||'GET',body=init.body?JSON.parse(init.body):null;
 if(url.origin!=='https://api.notion.com')throw Error('network is forbidden');
 const state=JSON.parse(fs.readFileSync(file));state.calls.push({method,path:url.pathname});let payload;
 if(method==='GET'&&url.pathname==='/v1/pages/'+pageId)payload={properties:{Name:{type:'title',title:[{plain_text:'EP.99｜原頁'}]}}};
 else if(method==='GET'&&url.pathname==='/v1/blocks/'+pageId+'/children')payload={results:state.blocks,has_more:false};
 else if(method==='PATCH'&&url.pathname==='/v1/blocks/'+pageId+'/children'){
  const created=body.children.map((b,i)=>({...b,id:'note-'+i,has_children:false,paragraph:{...b.paragraph,rich_text:b.paragraph.rich_text.map(r=>({...r,plain_text:r.text.content}))}}));
  state.blocks.push(...created);payload={results:created};
 }else throw Error('Unexpected request '+method+' '+url.pathname);
 fs.writeFileSync(file,JSON.stringify(state));return new Response(JSON.stringify(payload),{status:200});
};
""")
        node = self.root / 'node-note'
        node.write_text('#!/bin/sh\nexec ' + shlex.quote(shutil.which('node')) + ' --import ' + shlex.quote(str(preload)) + ' "$@"\n')
        node.chmod(0o700)
        self.settings['node'] = str(node)
        Path(self.settings['notion_config']).write_text('[mcp_servers.notion.env]\nOPENAPI_MCP_HEADERS = \'{"Authorization":"Bearer SYNTHETIC_TEST_ONLY"}\'\n')
        job = self.root / 'data/postrecord-jobs/ep99'
        job.mkdir(parents=True)
        (job / 'state.json').write_text(json.dumps({'status': 'BLOCKED', 'hold_reason': 'APPEND_DIFFERENT_TRANSCRIPT',
            'inputs': {'page': self.binding}, 'last_error_raw': 'PATCH /blocks/x/children -> HTTP 409: Conflict token=SYNTH_abc'}))
        record = MODULE.ensure_page_error_line(self.root, self.settings, 'ep99')
        self.assertEqual(record['status'], 'WRITTEN', record)
        state = json.loads(live.read_bytes())
        self.assertEqual([b['id'] for b in state['blocks']], ['script', 'note-0'])
        text = state['blocks'][-1]['paragraph']['rich_text'][0]['text']['content']
        self.assertRegex(text, r'^逐字稿未寫入（未校對稿） \d{4}-\d{2}-\d{2} \d{2}:\d{2}：PATCH /blocks/x/children -> HTTP 409: Conflict token=\[遮蔽\]$')
        self.assertEqual(sum(c['method'] == 'PATCH' for c in state['calls']), 1)
        self.assertEqual(MODULE.ensure_page_error_line(self.root, self.settings, 'ep99')['status'], 'WRITTEN')
        self.assertEqual(sum(c['method'] == 'PATCH' for c in json.loads(live.read_bytes())['calls']), 1)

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
        self.assertEqual(result['status'], 'NOTION_READBACK_VERIFIED')
        self.assertEqual(marker.read_text(), 'used')

    def test_source_change_does_not_reset_budget_or_replace_generation(self):
        first = self.run_job()
        state_file = self.root / 'data/postrecord-jobs/ep99/state.json'
        state = json.loads(state_file.read_bytes()); state['status'] = 'RETRY_WAIT'; state_file.write_text(json.dumps(state))
        self.binding['page_id'] = '12345678-1234-1234-1234-123456789abd'
        with self.assertRaisesRegex(ValueError, 'SOURCE_CHANGED'):
            self.run_job()
        self.assertTrue(Path(first['handoff']['transcript']).exists())
        self.assertEqual(self.calls, 1)

    def test_edited_generated_output_is_preserved_and_blocks_replay(self):
        first = self.run_job()
        target = Path(first['handoff']['transcript'])
        target.write_text('本人修訂')
        state_file = self.root / 'data/postrecord-jobs/ep99/state.json'
        state = json.loads(state_file.read_bytes()); state['status'] = 'RETRY_WAIT'; state_file.write_text(json.dumps(state))
        with self.assertRaisesRegex(ValueError, 'OUTPUT_CHANGED'):
            self.run_job()
        self.assertEqual(target.read_text(), '本人修訂')

    def test_asr_failure_resumes_download_and_exhausts_after_three_attempts(self):
        def fail(*_args, **_kwargs):
            raise RuntimeError('ASR unavailable')
        for attempt in range(3):
            with self.assertRaisesRegex(RuntimeError, 'ASR unavailable'):
                MODULE.run_job(self.root, 'ep99', self.settings, rss_bytes=self.rss(), transcribe=fail, _test_allow_loopback_http=True)
        with self.assertRaisesRegex(ValueError, 'POSTRECORD_HELD'):
            self.run_job()
        self.assertEqual(self.calls, 0)

    def test_failed_asr_resumes_without_another_download(self):
        def fail(*_args, **_kwargs):
            raise RuntimeError('temporary failure')
        with self.assertRaises(RuntimeError):
            MODULE.run_job(self.root, 'ep99', self.settings, rss_bytes=self.rss(), transcribe=fail, _test_allow_loopback_http=True)
        self.server.shutdown()
        self.assertEqual(self.run_job()['status'], 'NOTION_READBACK_VERIFIED')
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
            self.assertEqual(future.result()['status'], 'NOTION_READBACK_VERIFIED')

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
            'mode': 'production-vm', 'writerHost': 'Mac-mini', 'recordingNotionWriter': 'claude-app'}))
        for bad_host in ('jcv-code-dev', 'jcv-dev'):
            with self.assertRaisesRegex(ValueError, 'WRITER_HOST_MISMATCH'):
                MODULE.verify_runtime(repo, hostname=bad_host, env={})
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
        state['status'] = 'RETRY_WAIT'
        state['stages']['build']['status'] = 'running'
        state['stages']['notion'].update(status='failed')
        state_path.write_text(json.dumps(state))
        with self.assertRaisesRegex(ValueError, 'INTERRUPTED'):
            self.run_job()
        resumed = self.run_job(resume_interrupted=True)
        self.assertIn('build-2', resumed['handoff']['transcript'])
        self.assertTrue(Path(first['handoff']['transcript']).is_file())
        self.assertEqual(self.calls, 1)

    def test_notion_stages_check_apply_then_fresh_readback_and_never_reappend(self):
        result = self.run_job()
        self.assertEqual(result['status'], 'NOTION_READBACK_VERIFIED')
        self.assertEqual(len(self.notion_calls), 3)
        self.assertNotIn('--apply', self.notion_calls[0])
        self.assertIn('--apply', self.notion_calls[1])
        self.assertNotIn('--apply', self.notion_calls[2])
        self.assertNotEqual(self.notion_calls[0][self.notion_calls[0].index('--out-dir')+1],
            self.notion_calls[2][self.notion_calls[2].index('--out-dir')+1])
        self.run_job()
        self.assertEqual(len(self.notion_calls), 3)

    def test_notion_failure_exhausts_after_three_and_does_not_repeat_asr(self):
        def fail(argv, *args, **kwargs):
            if any(str(a).endswith('sync-transcript-to-notion.mjs') for a in argv):
                raise RuntimeError('prefix changed')
            return self.boundary(argv, *args, **kwargs)
        with mock.patch.object(MODULE, 'run_command', side_effect=fail):
            for _ in range(3):
                with self.assertRaises(RuntimeError): self.run_job()
        state = json.loads((self.root / 'data/postrecord-jobs/ep99/state.json').read_bytes())
        self.assertEqual(state['status'], 'BLOCKED')
        self.assertEqual(state['stages']['notion']['attempts'], 3)
        self.assertEqual(self.calls, 1)
        with self.assertRaisesRegex(ValueError, 'POSTRECORD_HELD'): self.run_job()

    def assert_notion_guard_blocks_immediately(self, reason):
        def fail(argv,*args,**kwargs):
            if any(str(a).endswith('sync-transcript-to-notion.mjs') for a in argv):
                raise ValueError(reason)
            return self.boundary(argv,*args,**kwargs)
        with mock.patch.object(MODULE,'run_command',side_effect=fail):
            with self.assertRaisesRegex(ValueError,reason): self.run_job()
        state=json.loads((self.root/'data/postrecord-jobs/ep99/state.json').read_bytes())
        self.assertEqual(state['status'],'BLOCKED')
        self.assertEqual(state['stages']['notion']['attempts'],1)
        notifier=mock.Mock()
        MODULE.run_tick(self.root,self.settings,self.rss(),now=QUIET_NOW,notifier=notifier)
        self.assertEqual(notifier.call_args.args[2:4],('ep99','BLOCKED'))
        self.assertIn('Notion 頁尾或原稿已變動',notifier.call_args.args[4])
        with self.assertRaisesRegex(ValueError,'POSTRECORD_HELD'): self.run_job()

    def test_notion_prefix_drift_notifies_on_first_attempt(self):
        self.assert_notion_guard_blocks_immediately('APPEND_PREFIX_CHANGED')

    def test_notion_different_transcript_notifies_on_first_attempt(self):
        self.assert_notion_guard_blocks_immediately('APPEND_DIFFERENT_TRANSCRIPT')

    def test_notion_unknown_tail_notifies_on_first_attempt(self):
        self.assert_notion_guard_blocks_immediately('APPEND_UNKNOWN_TAIL')

    def test_notion_apply_lost_response_recovers_from_synced_without_reappend(self):
        calls = 0
        def lose(argv, *args, **kwargs):
            nonlocal calls
            value = self.boundary(argv, *args, **kwargs)
            if '--apply' in argv:
                calls += 1
                raise RuntimeError('response lost')
            return value
        with mock.patch.object(MODULE, 'run_command', side_effect=lose):
            with self.assertRaises(RuntimeError): self.run_job()
            self.assertEqual(self.run_job()['status'], 'NOTION_READBACK_VERIFIED')
        self.assertEqual(calls, 1)

    def test_discovery_excludes_completed_old_episodes_even_if_misconfigured(self):
        registry = {'episodes': {f'ep{n}': {'episode': n, 'air_date': '2026-10-01', 'status': 'published'}
            for n in range(64, 73)}}
        registry['episodes']['ep71']['status'] = 'in_production'
        (self.root / 'episode-registry.json').write_text(json.dumps(registry))
        registry['episodes']['ep66']['status'] = 'in_production'
        registry['episodes']['ep72']['status'] = 'draft'
        (self.root / 'episode-registry.json').write_text(json.dumps(registry))
        self.assertEqual(MODULE.selected_episodes(self.root, self.settings), ['ep69','ep70','ep71'])
        for episode in ('ep64','ep65','ep67','ep68'):
            with self.subTest(episode=episode):
                settings = {**self.settings, 'backfill': [*self.settings['backfill'], episode]}
                with self.assertRaisesRegex(ValueError, 'SELECTION_INVALID'): MODULE.selected_episodes(self.root, settings)

    def test_protected_old_episodes_cannot_enter_direct_worker(self):
        for episode in ('ep64','ep65','ep67','ep68'):
            with self.assertRaisesRegex(ValueError,'EPISODE_NOT_SELECTED'):
                MODULE.run_job(self.root,episode,self.settings,rss_bytes=self.rss(),transcribe=self.asr)
        self.assertEqual(self.calls,0)
        self.assertFalse((self.root/'data/postrecord-jobs').exists())

    def assert_resolution_blocks(self, reason):
        with mock.patch.object(MODULE,'resolve_page',side_effect=ValueError(reason)) as resolver:
            with self.assertRaisesRegex(ValueError,reason):
                self.run_job()
            admission=json.loads((self.root/'data/postrecord-jobs/ep99/admission.json').read_bytes())
            self.assertEqual((admission['status'], admission['attempts']), ('BLOCKED', 1))
            notify=mock.Mock()
            MODULE.run_tick(self.root,self.settings,self.rss(),now=QUIET_NOW,notifier=notify)
            self.assertEqual(notify.call_args.args[2:4],('ep99','BLOCKED'))
            self.assertEqual(resolver.call_count, 1)
        self.assertEqual(self.calls,0)

    def test_page_resolution_zero_blocks_admission_and_notifies(self):
        self.assert_resolution_blocks('POSTRECORD_PAGE_MATCHES_0')

    def test_page_resolution_multiple_blocks_admission_and_notifies(self):
        self.assert_resolution_blocks('POSTRECORD_PAGE_MATCHES_2')

    def test_page_resolution_wrong_parent_blocks_immediately(self):
        self.assert_resolution_blocks('POSTRECORD_PAGE_PARENT_MISMATCH')

    def test_page_resolution_database_title_error_blocks_immediately(self):
        self.assert_resolution_blocks('POSTRECORD_DATABASE_TITLE_INVALID')

    def test_transient_resolver_failure_retries_next_tick_then_succeeds(self):
        notify=mock.Mock()
        with mock.patch.object(MODULE, 'resolve_page', side_effect=ValueError('POSTRECORD_BOUNDARY_FAILED')):
            result=MODULE.run_tick(self.root,self.settings,self.rss(),now=QUIET_NOW,notifier=notify)
        self.assertEqual(result[-1]['status'], 'RETRY_WAIT')
        admission=json.loads((self.root/'data/postrecord-jobs/ep99/admission.json').read_bytes())
        self.assertEqual(admission['attempts'], 1)
        self.assertFalse(any(call.args[3]=='BLOCKED' for call in notify.call_args_list))
        result=MODULE.run_tick(self.root,self.settings,self.rss(),now=QUIET_NOW,notifier=notify,transcribe=self.asr,_test_allow_loopback_http=True)
        self.assertEqual(result[-1]['status'], 'NOTION_READBACK_VERIFIED')

    def test_transient_resolver_exhaustion_survives_module_reload(self):
        notify=mock.Mock()
        for attempt in range(1, 4):
            # A fresh controller reads the same durable admission file each tick.
            SPEC.loader.exec_module(MODULE)
            with mock.patch.object(MODULE, 'resolve_page', side_effect=ValueError('POSTRECORD_BOUNDARY_FAILED')) as resolve:
                result=MODULE.run_tick(self.root,self.settings,self.rss(),now=QUIET_NOW,notifier=notify)
                self.assertEqual(resolve.call_count, 1)
            self.assertEqual(result[-1]['status'], 'BLOCKED' if attempt==3 else 'RETRY_WAIT')
            admission=json.loads((self.root/'data/postrecord-jobs/ep99/admission.json').read_bytes())
            self.assertEqual(admission['attempts'], attempt)
        with mock.patch.object(MODULE, 'resolve_page') as resolve:
            MODULE.run_tick(self.root,self.settings,self.rss(),now=QUIET_NOW,notifier=notify)
            resolve.assert_not_called()
        self.assertEqual(notify.call_args.args[2:4], ('ep99','BLOCKED'))
        self.assertIn('重試三次', notify.call_args.args[4])

    def test_unknown_failure_after_resolve_before_state_exhausts(self):
        original=MODULE.sha
        def fail_contract(data):
            if b'"rss_proof"' in data:
                raise RuntimeError('transient pre-state failure')
            return original(data)
        notify=mock.Mock()
        with mock.patch.object(MODULE,'sha',side_effect=fail_contract):
            for attempt in range(1,4):
                result=MODULE.run_tick(self.root,self.settings,self.rss(),now=QUIET_NOW,notifier=notify)
                admission=json.loads((self.root/'data/postrecord-jobs/ep99/admission.json').read_bytes())
                self.assertEqual(admission['attempts'],attempt)
                self.assertEqual(result[-1]['status'],'BLOCKED' if attempt==3 else 'RETRY_WAIT')
        self.assertFalse((self.root/'data/postrecord-jobs/ep99/state.json').exists())
        self.assertEqual(notify.call_args.args[2:4],('ep99','BLOCKED'))

    def test_interrupted_resolver_attempts_are_not_reset(self):
        with mock.patch.object(MODULE,'resolve_page',side_effect=KeyboardInterrupt('resolver interrupted')) as resolve:
            for attempt in range(1,4):
                with self.assertRaises(KeyboardInterrupt): self.run_job()
                admission=json.loads((self.root/'data/postrecord-jobs/ep99/admission.json').read_bytes())
                self.assertEqual(admission['attempts'],attempt)
            notify=mock.Mock()
            MODULE.run_tick(self.root,self.settings,self.rss(),now=QUIET_NOW,notifier=notify)
            self.assertEqual(resolve.call_count,3)
            self.assertEqual(notify.call_args.args[2:4],('ep99','BLOCKED'))

    def test_recording_window_edges(self):
        from datetime import datetime
        for day in ('2026-11-04', '2026-11-06'):
            for clock, blocked in [('12:50:00', False),('12:59:59',False),('13:00:00',True),('15:01:00',True),('21:59:59',True),('22:00:00',False)]:
                self.assertEqual(MODULE.recording_window(datetime.fromisoformat(day+'T'+clock+'+08:00')), blocked)
        self.assertFalse(MODULE.recording_window(datetime.fromisoformat('2026-11-05T16:00:00+08:00')))

    def test_notification_per_episode_status_deduplication_and_retry_failed_transport(self):
        sent=[]
        def send(text): sent.append(text); return {'action': 'notified'}
        for _ in range(2): MODULE.notify_event(self.root, self.settings, 'ep99', 'BLOCKED', '頁尾已修改', sender=send)
        MODULE.notify_event(self.root, self.settings, 'ep99', 'NOTION_READBACK_VERIFIED', sender=send)
        self.assertEqual(sent, ['EP99 逐字稿卡住：頁尾已修改','EP99 逐字稿已進 Notion'])
        fail=mock.Mock(return_value={'action':'send_failed'})
        MODULE.notify_event(self.root, self.settings, 'ep100', 'BLOCKED', '原因', sender=fail)
        MODULE.notify_event(self.root, self.settings, 'ep100', 'BLOCKED', '原因', sender=send)
        self.assertEqual(len(sent), 3)

    def test_tick_checks_overdue_all_episodes_before_one_job_and_notifies_success(self):
        from datetime import datetime
        notified=[]
        def notify(_root,_settings,episode,status,reason=''): notified.append((episode,status))
        result=MODULE.run_tick(self.root,self.settings,self.rss(),now=datetime.fromisoformat('2026-11-06T00:00:00+00:00'),
            notifier=notify,transcribe=self.asr,_test_allow_loopback_http=True)
        self.assertEqual(result[-1]['status'], 'NOTION_READBACK_VERIFIED')
        self.assertEqual(notified,[('ep99','OVERDUE'),('ep99','NOTION_READBACK_VERIFIED')])

    def test_system_notification_dedupes_by_taipei_date_only(self):
        from datetime import datetime
        send=mock.Mock(return_value={'action':'notified'})
        for at in ('2026-11-05T15:59:00+00:00','2026-11-05T15:59:59+00:00','2026-11-05T16:00:00+00:00'):
            now=datetime.fromisoformat(at)
            MODULE.notify_event(self.root,self.settings,'系統','BLOCKED','原因',sender=send,now=now)
            MODULE.notify_event(self.root,self.settings,'ep99','BLOCKED','原因',sender=send,now=now)
        self.assertEqual(send.call_count, 3)

    def test_backfill_never_sends_overdue_on_first_tick(self):
        from datetime import datetime
        registry={'episodes':{f'ep{n}':{'episode':n,'air_date':'2026-10-01','status':'published'} for n in (65,66,69)}}
        (self.root/'episode-registry.json').write_text(json.dumps(registry))
        items=b''.join(self.rss().split(b'<channel>')[1].split(b'</channel>')[0].replace(b'EP.99',f'EP.{n}'.encode()) for n in (65,66,69))
        notify=mock.Mock()
        with mock.patch.object(MODULE,'run_job',return_value={'episode':'ep66','status':'NOTION_READBACK_VERIFIED'}) as run_job:
            MODULE.run_tick(self.root,self.settings,b'<rss><channel>'+items+b'</channel></rss>',notifier=notify,now=datetime.fromisoformat('2026-11-06T00:00:00+00:00'))
        self.assertEqual(run_job.call_args.args[1], 'ep66')
        self.assertEqual([call.args[2:4] for call in notify.call_args_list], [('ep66','NOTION_READBACK_VERIFIED')])

    def test_in_production_rss_wait_and_date_errors(self):
        from datetime import datetime
        registry=json.loads((self.root/'episode-registry.json').read_bytes())
        registry['episodes']['ep99']['status']='in_production'
        (self.root/'episode-registry.json').write_text(json.dumps(registry))
        now=datetime.fromisoformat('2026-11-06T00:00:00+00:00')
        for feed, alert in ((self.rss().replace(b'EP.99',b'EP.98'),False),
            (self.rss().replace(b'Sun, 01 Nov 2026 12:00:00',b'Fri, 06 Nov 2026 01:00:00'),False),
            (self.rss().replace(b'Sun, 01 Nov 2026 12:00:00',b'Sat, 31 Oct 2026 12:00:00'),True),
            (self.rss().replace(b'Sun, 01 Nov 2026 12:00:00',b'Sun, 08 Nov 2026 12:00:00'),True)):
            notify=mock.Mock()
            with mock.patch.object(MODULE,'run_job') as job:
                result=MODULE.run_tick(self.root,self.settings,feed,now=now,notifier=notify)
                job.assert_not_called()
            self.assertEqual(result[0]['status'],'WAITING_RSS_PROOF')
            self.assertEqual(notify.call_count, int(alert))
        with mock.patch.object(MODULE,'run_job',return_value={'episode':'ep99','status':'NOTION_READBACK_VERIFIED'}) as job:
            MODULE.run_tick(self.root,self.settings,self.rss(),now=now,notifier=mock.Mock())
            job.assert_called_once()

    def test_published_missing_rss_still_alerts(self):
        notify=mock.Mock()
        MODULE.run_tick(self.root,self.settings,self.rss().replace(b'EP.99',b'EP.98'),now=QUIET_NOW,notifier=notify)
        self.assertEqual(notify.call_args.args[2:4], ('ep99','RSS_PROOF_FAILED'))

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
        config = {'mode': 'production-vm', 'writerHost': 'Mac-mini',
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
            self.assertEqual(MODULE.verify_runtime(repo, hostname='Mac-mini', env=env)['model'], str(model))
        for required in ('tools/render-shorts.mjs', 'tools/voice-lexicon-candidates.py'):
            with self.subTest(required=required):
                manifest.write_text(json.dumps({'schema': 'podcast-vm-runtime/v1',
                    'files': [p for p in pins if p['path'] != 'podcast/' + required]}))
                env['PODCAST_VM_MANIFEST_SHA256'] = hashlib.sha256(manifest.read_bytes()).hexdigest()
                with self.assertRaisesRegex(ValueError, 'POSTRECORD_SOURCE_PINS_REQUIRED'):
                    MODULE.verify_runtime(repo, hostname='Mac-mini', env=env)
        manifest.write_text(json.dumps({'schema': 'podcast-vm-runtime/v1', 'files': pins}))
        env['PODCAST_VM_MANIFEST_SHA256'] = hashlib.sha256(manifest.read_bytes()).hexdigest()
        (model / 'model.bin').write_bytes(b'foreign weights')
        with self.assertRaisesRegex(ValueError, 'LOCAL_MODEL_PIN_MISMATCH'):
            MODULE.verify_runtime(repo, hostname='Mac-mini', env=env)
        (model / 'model.bin').write_bytes(b'model fixture')
        manifest.write_text(json.dumps({'schema': 'podcast-vm-runtime/v1', 'files': pins[1:]}))
        env['PODCAST_VM_MANIFEST_SHA256'] = hashlib.sha256(manifest.read_bytes()).hexdigest()
        with self.assertRaisesRegex(ValueError, 'POSTRECORD_SOURCE_PINS_REQUIRED'):
            MODULE.verify_runtime(repo, hostname='Mac-mini', env=env)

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
        self.assertEqual(result['status'], 'NOTION_READBACK_VERIFIED')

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
        state['stages']['notion'].update(status='failed')
        state_path.write_text(json.dumps(state))
        registry = json.loads((self.root / 'episode-registry.json').read_bytes())
        registry['episodes']['ep100'] = {'episode': 100, 'air_date': '2026-11-01', 'status': 'published'}
        (self.root / 'episode-registry.json').write_text(json.dumps(registry))
        (self.root / 'ep100').mkdir()
        # Newly published registry entries require no manual page configuration.
        # Adding another configured episode must not change an existing job's binding.
        feed = self.rss().replace(b'</channel>', self.rss().split(b'<channel>')[1].split(b'</channel>')[0].replace(b'EP.99', b'EP.100') + b'</channel>')
        result = MODULE.run_tick(self.root, self.settings, feed, now=QUIET_NOW, transcribe=self.asr, _test_allow_loopback_http=True)
        self.assertEqual(result[-1]['episode'], 'ep100')
        self.assertEqual(result[-1]['status'], 'NOTION_READBACK_VERIFIED')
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
        initial = self.run_job()
        state_file = self.root / 'data/postrecord-jobs/ep99/state.json'
        state = json.loads(state_file.read_bytes())
        state['status'] = 'RETRY_WAIT'
        state['stages']['notion'].update(status='failed')
        state_file.write_text(json.dumps(state))
        directories=[]
        def observe(argv, directory, log, lock_fd, **kwargs):
            target=Path(argv[argv.index('--out-dir')+1]); directories.append(target)
            if len(directories)==1:
                self.boundary(argv,directory,log,lock_fd,**kwargs)
            # Fresh readback deliberately has no summary; old success cannot count.
        with mock.patch.object(MODULE,'run_command',side_effect=observe):
            with self.assertRaises(FileNotFoundError): self.run_job()
        self.assertNotEqual(directories[0],directories[1])
        state=json.loads(state_file.read_bytes())
        self.assertEqual(state['status'],'RETRY_WAIT')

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

    def test_main_exception_notification_only_fires_on_mac_mini(self):
        import datetime as dt, io, runpy, socket, subprocess, types
        class TuesdayDateTime(dt.datetime):
            @classmethod
            def now(cls, tz=None):
                base = dt.datetime(2026, 12, 8, 4, 0, tzinfo=dt.timezone.utc)
                return base.astimezone(tz) if tz else base
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / 'repo'
            script = repo / 'podcast/tools/run-postrecord-transcript.py'
            script.parent.mkdir(parents=True)
            (repo / 'podcast/data').mkdir(parents=True)
            script.write_bytes(MODULE_PATH.read_bytes())
            calls = []
            def fake_run(cmd, **kwargs):
                calls.append(cmd)
                return types.SimpleNamespace(returncode=0, stdout=json.dumps({'action': 'notified'}))
            for host, expect_calls in (('Mac-mini.local', 1), ('jcv-dev', 0), ('jcv-code-dev', 0)):
                calls.clear()
                stderr = io.StringIO()
                with mock.patch.object(sys, 'argv', [str(script), '--tick']), \
                        mock.patch.object(sys, 'stderr', stderr), \
                        mock.patch.object(dt, 'datetime', TuesdayDateTime), \
                        mock.patch.object(socket, 'gethostname', return_value=host), \
                        mock.patch.object(subprocess, 'run', side_effect=fake_run):
                    with self.assertRaises(SystemExit) as cm:
                        runpy.run_path(str(script), run_name='__main__')
                self.assertEqual(cm.exception.code, 2, stderr.getvalue())
                self.assertIn('POSTRECORD_BLOCKED:', stderr.getvalue())
                self.assertEqual(len(calls), expect_calls, f'host={host} stderr={stderr.getvalue()}')
                if expect_calls:
                    self.assertEqual(calls[0][0], '/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/node')
                    self.assertIn('設定、來源檢查或上架資料讀取失敗', calls[0][4])


if __name__ == '__main__':
    unittest.main()
