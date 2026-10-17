"""Synthetic fixtures: actual B importer -> actual D CLI; no app/content proof."""
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('ep65_b_fixture', Path(__file__).with_name('ep65-app-intake.test.py'))
b_fixture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b_fixture)


class ProducerConsumer(unittest.TestCase):
    def test_real_b_intake_to_d_subject_and_exact_originals(self):
        fixture = b_fixture.Intake('test_preserve_exact_bytes_and_bind_manifest')
        fixture.setUp()
        self.addCleanup(fixture.doCleanups)
        title = '## 推薦標題\nEP.65 工具接線fixture\n\n## 節目描述\n合成測試，不是本人選稿或Claude app真稿。\n'.encode()
        (fixture.sub / 'title-and-description.md').write_bytes(title)
        for row in fixture.sm['files']:
            if row['path'] == 'title-and-description.md':
                row.update(bytes=len(title), sha256=hashlib.sha256(title).hexdigest())
        fixture.update_submission()
        received = fixture.receive()
        (fixture.root / 'episode-registry.json').write_text(json.dumps({
            'active_episode': 'ep65',
            'episodes': {'ep65': {'episode': 65, 'air_date': '2026-10-21', 'slot_type': 'wed', 'status': 'planned'}},
        }))

        def command(*args):
            result = subprocess.run(['node', str(ROOT / 'podcast/tools/ep65-flow.mjs'), *args], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            return json.loads(result.stdout)

        package_original = (fixture.package / 'manifest.json').read_bytes()
        command('init', '--root', str(fixture.root), '--package-directory', str(fixture.package),
                '--package-sha', fixture.package_sha, '--skill-sha', fixture.skill_sha)
        command('register', '--root', str(fixture.root), '--candidate', str(Path(received['directory']) / 'manifest.json'))
        result = command('status', '--root', str(fixture.root))
        config = json.loads((fixture.root / 'data/ep65-flow/config.json').read_bytes())
        self.assertEqual((fixture.package / 'manifest.json').read_bytes(), package_original)
        self.assertEqual(config['packageProof']['manifestSha'], fixture.package_sha)
        for name, key in [('native.json', 'nativeSha'), ('native-transport.json', 'transportSha'), ('export-source.py', 'exporterSha'), ('source-manifest.json', 'sourceManifestSha')]:
            self.assertEqual(config['packageProof'][key], hashlib.sha256((fixture.package / name).read_bytes()).hexdigest())
        candidate = result['candidates'][0]
        self.assertEqual(candidate['contentSha'], received['subject_sha256'])
        self.assertEqual(candidate['packageSha'], fixture.package_sha)
        self.assertEqual(candidate['checks']['status'], 'NOT_RUN')
        self.assertFalse(result['recordingReady'])
        stored = fixture.root / 'data/ep65-flow' / candidate['relative']
        for name in ['broadcast-script.md', 'title-and-description.md', 'candidate-review.md', 'submission.json']:
            self.assertEqual((stored / name).read_bytes(), (fixture.sub / name).read_bytes())
        proof = json.loads((fixture.package / 'source-manifest.json').read_bytes())
        chunk_path = fixture.package / proof['chunks'][0]['native_path']
        chunk_path.write_bytes(chunk_path.read_bytes() + b' ')
        blocked = subprocess.run(['node', str(ROOT / 'podcast/tools/ep65-flow.mjs'), 'status', '--root', str(fixture.root)], capture_output=True, text=True)
        self.assertEqual(blocked.returncode, 2)
        self.assertFalse(json.loads(blocked.stdout)['ok'])


if __name__ == '__main__':
    unittest.main()
