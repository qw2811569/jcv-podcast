"""JP-101 intake fixtures and real append-only client with an offline Notion API."""

import copy
from decimal import Decimal
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import unittest


TOOLS = Path(__file__).resolve().parents[1] / 'tools'
PAGE = '39241c31-5276-80ff-958e-f1732da23fbb'
ZH = '大家好，歡迎收聽韭菜之聲。這一集談台股盤勢與產業。'


class ExternalTranscriptTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.raw = self.root / 'raw'
        self.raw.mkdir()
        self.staged = self.root / 'staged'
        self.ep = self.staged / 'ep34'
        self.result = {'episode': 34, 'language': 'zh', 'segments': [
            {'start': i * 1.21, 'end': i * 1.21 + 0.9, 'text': f' {ZH}第{i}段。'}
            for i in range(12)]}

    def inputs(self, result, plain=None):
        text = ''.join(seg['text'] for seg in result['segments'])
        (self.raw / 'ep34.json').write_text(json.dumps({'text': text, **result}), encoding='utf-8')
        (self.raw / 'ep34.txt').write_text(text if plain is None else plain, encoding='utf-8')

    def convert(self, *extra):
        return subprocess.run([sys.executable, '-B', str(TOOLS / 'import-external-transcript.py'),
                               '--episode', 'ep34', '--input-dir', str(self.raw),
                               '--staged-root', str(self.staged), *extra],
                              text=True, capture_output=True, timeout=10)

    def test_provenance_timestamps_hashes_and_no_overwrite(self):
        self.inputs(self.result)
        # Vanilla MLX JSON has no episode field. The optional producer receipt asserts it.
        data = copy.deepcopy(self.result)
        del data['episode']
        self.inputs(data)
        extra = {'episode': 'ep34', 'model': 'mlx-community/whisper-large-v3-mlx',
                 'initial_prompt': '請用繁體中文轉錄。', 'source_audio_url': 'https://example.com/ep34.mp3',
                 'source_audio_sha256': 'a' * 64}
        (self.raw / 'ep34.provenance.json').write_text(json.dumps(extra), encoding='utf-8')
        raw_before = {p.name: p.read_bytes() for p in self.raw.iterdir()}
        output = self.convert()
        self.assertEqual(output.returncode, 0, output.stderr)
        self.assertIn('STAGED ep34 segments=12 simplified=0/', output.stdout)
        self.assertEqual(raw_before, {p.name: p.read_bytes() for p in self.raw.iterdir()})
        receipt = json.loads((self.ep / 'provenance.json').read_bytes())
        self.assertEqual(receipt['engine'], 'mlx-whisper')
        self.assertFalse(receipt['audio_identity_verified'])
        for key in extra.keys() - {'episode'}:
            self.assertEqual(receipt[key], extra[key])
        self.assertEqual(receipt['inputs_sha256'], {n: hashlib.sha256(b).hexdigest() for n, b in raw_before.items()})
        timeline = json.loads((self.ep / 'timeline.json').read_bytes())['segments']
        self.assertEqual(Decimal(timeline[1]['start_seconds']), Decimal('1.21'))
        self.assertEqual(Decimal(timeline[1]['end_seconds']), Decimal('2.11'))
        canonical = (self.ep / 'transcript.notion.md').read_bytes().splitlines(keepends=True)
        self.assertIn('未校對'.encode(), canonical[0])
        self.assertEqual(b''.join(canonical[2:]), (self.ep / 'source-narration.txt').read_bytes())
        manifest = (self.ep / 'SHA256SUMS').read_text().splitlines()
        self.assertEqual(len(manifest), 4)
        for entry in manifest:
            checksum, name = entry.split('  ')
            self.assertEqual(hashlib.sha256((self.ep / name).read_bytes()).hexdigest(), checksum)
        self.assertIn('staging already exists', self.convert().stderr)
        self.assertEqual(manifest, (self.ep / 'SHA256SUMS').read_text().splitlines())

    def test_rejects_bad_inputs_without_staging(self):
        for change, message in (
            (lambda d: d.update(episode=35), 'episode mismatch'),
            (lambda d: d.update(language='en'), 'language is not Chinese'),
            (lambda d: d['segments'][0].update(text='   '), 'empty narration'),
            (lambda d: d['segments'][0].update(text='甲\n乙'), 'embedded control'),
            (lambda d: d['segments'][0].update(text='~~逐字稿~~'), 'reserved'),
            (lambda d: d['segments'][0].update(start=-1), 'expected numeric seconds'),
            (lambda d: d['segments'][0].update(end=True), 'expected numeric seconds'),
            (lambda d: d['segments'][0].update(end=float('nan')), 'invalid JSON'),
            (lambda d: d['segments'][1].update(start=0.5), 'timestamps overlap'),
            (lambda d: d['segments'][1].update(end=1), 'timestamps overlap'),
            (lambda d: d.update(segments=d['segments'][:9]), 'at least 10 segments'),
            (lambda d: [s.update(text='大家好，欢迎收听韭菜之声。这一集谈台湾盘势与产业。') for s in d['segments']],
             'simplified indicators'),
            (lambda d: d.update(source_audio_sha256='x' * 64), 'invalid source audio SHA-256'),
            (lambda d: d.update(source_audio_url='https://example.com/ep34.mp3?sig=private'),
             'public HTTPS'),
        ):
            with self.subTest(message=message):
                result = copy.deepcopy(self.result)
                change(result)
                self.inputs(result)
                output = self.convert()
                self.assertEqual(output.returncode, 2, output)
                self.assertIn(message, output.stderr)
                self.assertFalse(self.ep.exists())

    def test_rejects_text_mismatch_and_mislabeled_provenance(self):
        self.inputs(self.result, plain='另一集的逐字稿。')
        self.assertIn('TXT and JSON segment text differ', self.convert().stderr)
        self.inputs(self.result)
        sidecar = self.raw / 'ep34.provenance.json'
        sidecar.write_text('{"episode":"ep35"}')
        self.assertIn('episode mismatch', self.convert().stderr)
        sidecar.write_text('{"episode":"ep34","model":"producer-one"}')
        self.inputs({**self.result, 'model': 'producer-two'})
        self.assertIn('conflicting provenance: model', self.convert().stderr)
        self.assertFalse(self.ep.exists())

    def test_timecoded_txt_is_cross_checked(self):
        lines = [f'[00:{int(segment["start"]):02}] {segment["text"].strip()}'
                 for segment in self.result['segments']]
        self.inputs(self.result, '\n'.join([lines[0].replace('00:00', '00:01'), *lines[1:]]))
        self.assertIn('including any TXT timecodes', self.convert().stderr)
        self.inputs(self.result, '\n'.join(lines) + '\n')
        output = self.convert()
        self.assertEqual(output.returncode, 0, output.stderr)

    def test_mlx_empty_zero_duration_marker_is_audited(self):
        self.result['segments'].insert(1, {'start': 0.9, 'end': 0.9, 'text': ''})
        self.inputs(self.result)
        output = self.convert()
        self.assertEqual(output.returncode, 0, output.stderr)
        proof = json.loads((self.ep / 'provenance.json').read_bytes())
        self.assertEqual(proof['segments'], 12)
        self.assertEqual(proof['skipped_empty_zero_duration_segment_numbers'], [2])

    def test_macbook_segments_array_and_metadata(self):
        segments = self.result['segments']
        (self.raw / 'ep34.segments.json').write_text(json.dumps(segments))
        (self.raw / 'ep34.txt').write_text(''.join(s['text'] for s in segments), encoding='utf-8')
        meta = self.raw / 'ep34.meta.json'
        data = {'episode': 34, 'title': 'EP.34｜測試', 'engine': 'mlx-whisper 0.4.3 (direct call, MacBook)',
                'model': 'mlx-community/whisper-large-v3-mlx', 'initial_prompt': '以繁體中文轉錄。',
                'audio_url': 'https://m.cdn.firstory.me/audio/ep34.mp3?v=1234567891234',
                'audio_sha256': 'b' * 64, 'segments': 12, 'machine_transcript_unreviewed': True}
        meta.write_text(json.dumps({**data, 'title': 'EP.35｜其他集'}))
        self.assertIn('episode title', self.convert().stderr)
        meta.write_text(json.dumps(data))
        out = self.convert()
        self.assertEqual(out.returncode, 0, out.stderr)
        proof = json.loads((self.ep / 'provenance.json').read_bytes())
        self.assertEqual(proof['engine'], 'mlx-whisper')
        self.assertEqual(proof['engine_details'], data['engine'])
        self.assertEqual(proof['source_audio_url'], data['audio_url'])
        self.assertEqual(proof['source_audio_sha256'], data['audio_sha256'])
        self.assertEqual(proof['input_timing_filename'], 'ep34.segments.json')
        self.assertEqual(set(proof['inputs_sha256']), {'ep34.segments.json', 'ep34.meta.json', 'ep34.txt'})

    def test_missing_file_symlink_and_staging_inside_input_rejected(self):
        self.assertEqual(self.convert().returncode, 2)
        self.inputs(self.result)
        txt = self.raw / 'ep34.txt'
        txt.rename(self.root / 'other.txt')
        txt.symlink_to(self.root / 'other.txt')
        self.assertEqual(self.convert().returncode, 2)
        self.assertIn('cannot be created in the raw inputs', self.convert('--staged-root', str(self.raw / 'new')).stderr)
        self.assertFalse(self.ep.exists())

    def test_actual_writer_check_accepts_candidate_and_keeps_existing(self):
        self.inputs(self.result)
        converted = self.convert()
        self.assertEqual(converted.returncode, 0, converted.stderr)
        receipt = json.loads((self.ep / 'provenance.json').read_bytes())
        for field in ('model', 'initial_prompt', 'source_audio_url', 'source_audio_sha256'):
            self.assertEqual(receipt[field], 'unknown')
        config = self.root / 'synthetic-notion.toml'
        config.write_text('[mcp_servers.notion.env]\nOPENAPI_MCP_HEADERS = \'{"Authorization":"Bearer SYNTHETIC_TEST_ONLY"}\'\n')
        existing_path = self.root / 'existing-heading'
        preload = self.root / 'fetch-fixture.mjs'
        preload.write_text(f'const pageId={json.dumps(PAGE)};\nconst file={json.dumps(str(existing_path))};\n'
                           + r"""
import fs from 'node:fs'
const text = content => [{type:'text',text:{content},plain_text:content}]
const prefix = {id:'prefix-0',type:'paragraph',has_children:false,paragraph:{rich_text:text('原口播稿保留')}}
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input)
  if (url.origin !== 'https://api.notion.com' || init.method !== 'GET') throw Error('non-fixture or mutation')
  let payload
  if (url.pathname === '/v1/pages/' + pageId) {
    payload = {id:pageId,properties:{Name:{type:'title',title:text('EP.34｜測試')}}}
  } else if (url.pathname === '/v1/blocks/' + pageId + '/children') {
    const blocks = [prefix]
    if (fs.existsSync(file)) blocks.push({id:'existing-1',type:'heading_1',has_children:false,
      heading_1:{rich_text:text(fs.readFileSync(file, 'utf8'))}})
    payload = {results:blocks,has_more:false}
  } else throw Error('unknown fixture route')
  return new Response(JSON.stringify(payload))
}
""", encoding='utf-8')
        node = shutil.which('node')
        self.assertIsNotNone(node, 'Node is required for append-only compatibility proof')

        def run(label):
            out = self.root / label
            result = subprocess.run([node, '--import', str(preload), str(TOOLS / 'sync-transcript-to-notion.mjs'),
                                     '--append-only', '--page-id', PAGE, '--expect-title-prefix', 'EP.34｜',
                                     '--config', str(config), '--out-dir', str(out),
                                     '--transcript', str(self.ep / 'transcript.notion.md'),
                                     '--source-transcript', str(self.ep / 'source-narration.txt')],
                                    text=True, capture_output=True, timeout=10)
            return result, out / 'notion-append-only-check-summary.json'

        result, summary = run('append')
        self.assertEqual(result.returncode, 0, result.stderr)
        plan = json.loads(summary.read_bytes())
        self.assertEqual((plan['live_state'], plan['page_id'], plan['preserved_blocks']), ('append', PAGE, 1))
        self.assertFalse(plan['mutation_performed'])
        self.assertEqual(plan['archive_blocks'], 0)
        self.assertTrue(plan['timecode_validation']['allSourceLinesMatched'])
        self.assertEqual(plan['timecode_validation']['sampleCount'], 10)
        existing_path.write_text('逐字稿（正式上架音檔，非錄音母帶 · 含 0 支短影音標記 · ASR 初稿未聽校）')
        result, summary = run('existing')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(summary.read_bytes())['live_state'], 'existing')
        existing_path.write_text((self.ep / 'transcript.notion.md').read_text().splitlines()[0][2:])
        result, _ = run('unproofread-conflict')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('APPEND_DIFFERENT_TRANSCRIPT', result.stderr)

    @unittest.skipUnless(sys.platform == 'linux', 'native timeout, flock, sha256sum and systemctl CLI fixture')
    def test_linux_sidecar_checks_review_binding_and_makes_only_one_patch_on_421_or_429(self):
        self.inputs(self.result)
        converted = self.convert()
        self.assertEqual(converted.returncode, 0, converted.stderr)
        home = self.root / 'home'
        package = home / '.local/share/jcv-podcast-transcript-backfill'
        package.mkdir(parents=True)
        (package / 'staged').symlink_to(self.staged, target_is_directory=True)
        source = TOOLS.parents[1] / 'docs/reviews/jp101'
        shutil.copyfile(source / 'notion-guard.mjs', package / 'notion-guard.mjs')
        repo = home / 'app/jcv-podcast'
        (repo / 'podcast').mkdir(parents=True)
        (repo / 'podcast/tools').symlink_to(TOOLS, target_is_directory=True)
        (repo / 'deploy').mkdir()
        fake_manifest = b'fixture manifest only\n'
        (repo / 'deploy/vm-runtime-manifest.json').write_bytes(fake_manifest)
        # Substitute only host identity and deployment manifest bytes in the test copy.
        script = (source / 'run-one.sh').read_text()
        script = re.sub(r'^.*\|\| die WRONG_HOST$', ': # fixture host', script, flags=re.M)
        script, count = re.subn(r'^[0-9a-f]{64}(  deploy/vm-runtime-manifest.json)$',
                                hashlib.sha256(fake_manifest).hexdigest() + r'\1', script, flags=re.M)
        self.assertEqual(count, 1)
        runner = package / 'run-one.fixture.sh'
        runner.write_text(script)
        attempt = 'p3-120da3cd-v9'
        target = '120da3cd7ae0771099fe41a37d108ab40c14403a'
        pin = '9914ccf31bfeb255fbc5e2d9f24411b2db1e68f0c0e15a255f2adfbd0adc3665'
        state = home / '.local/state/jcv-podcast/deploy-backups' / attempt / 'state.json'
        release = home / '.config/jcv-podcast/release.json'
        for path, data in ((state, {'attempt': attempt, 'target': target, 'status': 'DEPLOYED_VERIFIED'}),
                           (release, {'attempt': attempt, 'release_sha': target, 'manifest_sha256': pin})):
            path.parent.mkdir(parents=True)
            path.write_text(json.dumps(data))
        config = home / '.codex/config.toml'
        config.parent.mkdir()
        config.write_text('[mcp_servers.notion.env]\nOPENAPI_MCP_HEADERS = \'{"Authorization":"Bearer SYNTHETIC_TEST_ONLY"}\'\n')
        patches = self.root / 'patch-count'
        preload = self.root / 'notion-fixture.mjs'
        preload.write_text(f'const pageId={json.dumps(PAGE)};\nconst patches={json.dumps(str(patches))};\n' + r"""
import fs from 'node:fs'
import https from 'node:https'
import { EventEmitter } from 'node:events'
import { syncBuiltinESMExports } from 'node:module'
import { Readable } from 'node:stream'
const db = '2f241c31-5276-80b9-aacb-dec0a438b0a8'
const text = content => [{type:'text',text:{content},plain_text:content}]
const page = {id:pageId,parent:{type:'database_id',database_id:db},properties:{Name:{type:'title',title:text('EP.34｜測試')}}}
const fold = {id:'toggle-fixture',type:'toggle',has_children:true,toggle:{rich_text:text('可展開正文')}}
const child = {id:'child-fixture',type:'paragraph',has_children:false,paragraph:{rich_text:text('人工核對這一段')}}
globalThis.fetch = async (input, init) => {
  const url = new URL(input)
  if (url.origin !== 'https://api.notion.com' || init.redirect !== 'error') throw Error('unexpected fixture route')
  const key = init.method + ' ' + url.pathname
  let payload
  if (key === 'GET /v1/databases/' + db) payload = {properties:{Name:{type:'title'}}}
  else if (key === 'POST /v1/databases/' + db + '/query') payload = {results:[page],has_more:false}
  else if (key === 'GET /v1/pages/' + pageId) payload = page
  else if (key === 'GET /v1/blocks/' + pageId + '/children') payload = {results:[fold],has_more:false}
  else if (key === 'GET /v1/blocks/' + fold.id + '/children') payload = {results:[child],has_more:false}
  else throw Error('unknown fixture route ' + key)
  return new Response(JSON.stringify(payload))
}
https.request = (url, options, respond) => {
  if (url.href !== 'https://api.notion.com/v1/blocks/' + pageId + '/children' ||
      options.method !== 'PATCH' || options.agent !== false) throw Error('unexpected HTTPS request')
  const req = new EventEmitter()
  req.end = () => {
    fs.appendFileSync(patches, '1\n')
    const body = Readable.from([Buffer.from('{}')])
    body.statusCode = Number(process.env.FIXTURE_PATCH_STATUS)
    process.nextTick(() => respond(body))
  }
  return req
}
syncBuiltinESMExports()
""")
        node = home / '.local/share/node-v24.13.1-linux-x64/bin/node'
        node.parent.mkdir(parents=True)
        node.write_text('#!/bin/sh\nexec ' + shlex.quote(shutil.which('node')) + ' --import ' +
                        shlex.quote(str(preload)) + ' "$@"\n')
        node.chmod(0o700)
        bin_dir = self.root / 'bin'
        bin_dir.mkdir()
        stub = bin_dir / 'systemctl'
        stub.write_text(r"""#!/bin/bash
case "$2" in
  list-units|list-jobs) ;;
  show) echo inactive ;;
  list-timers)
    next=$(/usr/bin/date -d "+${FIXTURE_GAP:-4} minutes" '+%a %F %T %Z')
    printf '%s 4min - - jcv-podcast-release.timer jcv-podcast@release.service\n' "$next"
    ;;
  *) exit 8 ;;
esac
""")
        stub.chmod(0o700)
        clock = bin_dir / 'date'
        clock.write_text('#!/bin/sh\nprintf "%s\\n" "2026-11-27 2248"\n')
        clock.chmod(0o700)
        manifest = hashlib.sha256((self.ep / 'SHA256SUMS').read_bytes()).hexdigest()

        def run(mode, *args, gap='4', patch_status='429'):
            env = dict(os.environ, HOME=str(home), PATH=f'{bin_dir}:{os.environ["PATH"]}',
                       FIXTURE_GAP=gap, FIXTURE_PATCH_STATUS=patch_status)
            return subprocess.run(['bash', str(runner), mode, 'ep34', *args], env=env,
                                  text=True, capture_output=True, timeout=20)

        tail = run('tail')
        self.assertEqual(tail.returncode, 0, tail)
        self.assertIn('"notion_writes":0', tail.stdout)
        checked = run('check', manifest)
        self.assertEqual(checked.returncode, 0, checked)
        check_sha = re.search(r'JP101_CHECK_SUMMARY_SHA (\w+)', checked.stdout)[1]
        trees_sha = re.search(r'JP101_PREFIX_TREES_SHA (\w+)', checked.stdout)[1]
        receipts = package / 'receipts/ep34'
        nested = (receipts / 'check/notion-append-before-prefix-trees.json').read_text()
        self.assertIn('child-fixture', nested)
        denied = run('apply', manifest, check_sha)
        self.assertIn('OPERATOR_REVIEW_MISSING', denied.stderr)
        raw_json, raw_txt = [hashlib.sha256((self.raw / f'ep34.{ext}').read_bytes()).hexdigest()
                             for ext in ('json', 'txt')]
        denied = run('review', manifest, check_sha, trees_sha, raw_txt, raw_json, 'source-receipt')
        self.assertIn('REVIEW_BINDING_MISMATCH', denied.stderr)
        approved = run('review', manifest, check_sha, trees_sha, raw_json, raw_txt, 'source-receipt')
        self.assertEqual(approved.returncode, 0, approved)
        denied = run('apply', manifest, check_sha, gap='1')
        self.assertIn('TIMER_GAP_TOO_SHORT_OR_UNKNOWN', denied.stderr)
        self.assertFalse((receipts / 'APPLY_ATTEMPT').exists())
        self.assertFalse(patches.exists())
        for i, (status, cause) in enumerate((('429', 'JP101_APPEND_RATE_LIMITED_NO_REPLAY'),
                                             ('421', 'HTTP 421')), 1):
            with self.subTest(status=status):
                limited = run('apply', manifest, check_sha, patch_status=status)
                self.assertIn('APPLY_UNCONFIRMED_DO_NOT_RETRY', limited.stderr)
                self.assertTrue((receipts / 'APPLY_ATTEMPT').exists())
                self.assertIn(cause, (receipts / 'apply/writer.log').read_text())
                self.assertIn('APPLY_ALREADY_ATTEMPTED', run('apply', manifest, check_sha).stderr)
                self.assertEqual(patches.read_text(), '1\n' * i)
                # Reset the isolated fake receipts to exercise the other status, never on production.
                (receipts / 'APPLY_ATTEMPT').unlink()
                shutil.rmtree(receipts / 'apply')


if __name__ == '__main__':
    unittest.main()
