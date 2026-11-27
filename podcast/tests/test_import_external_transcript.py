"""JP-101 intake fixtures and real append-only client with an offline Notion API."""

import copy
from decimal import Decimal
import hashlib
import json
from pathlib import Path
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


if __name__ == '__main__':
    unittest.main()
