"""The real release package must reject source and projection drift."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[2]
SKILL = Path('podcast/skills/desktop-writer')
CHECK = ROOT / 'podcast/tools/check-desktop-writer-sources.py'
PACK = ROOT / 'podcast/tools/package-desktop-writer.py'


class SkillSourcesTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        shutil.copytree(ROOT / SKILL, self.root / SKILL)
        manifest = json.loads((self.root / SKILL / 'references/source-manifest.json').read_text())
        for source in manifest.get('sources', {}):
            target = self.root / source
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / source, target)

    def check(self):
        return subprocess.run(['python3', str(CHECK), '--root', str(self.root)], capture_output=True, text=True)

    def edit_manifest(self, edit):
        p = self.root / SKILL / 'references/source-manifest.json'
        manifest = json.loads(p.read_text())
        edit(manifest)
        p.write_text(json.dumps(manifest, ensure_ascii=False))

    def test_real_sources_pass(self):
        result = self.check()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('PASS', result.stdout)

    def test_new_owner_ruling_requires_projection_review(self):
        p = self.root / 'podcast/decisions/owner-rulings.jsonl'
        with p.open('a') as f:
            f.write('{"id":"R999","operationalized":"new decision"}\n')
        self.assertNotEqual(self.check().returncode, 0)

    def test_changed_ruling_rejected_even_if_whole_ledger_hash_re_pinned(self):
        rel = 'podcast/decisions/owner-rulings.jsonl'
        p = self.root / rel
        p.write_text(p.read_text().replace('R075', 'R999'))
        self.edit_manifest(lambda m: m['sources'].__setitem__(rel, hashlib.sha256(p.read_bytes()).hexdigest()))
        self.assertNotEqual(self.check().returncode, 0)

    def test_changed_reference_rejected(self):
        p = self.root / SKILL / 'references/app-card-rules.md'
        p.write_text(p.read_text().replace('晚發照計分', '晚發不計分'))
        self.assertNotEqual(self.check().returncode, 0)

    def test_deleted_reference_binding_rejected_after_rehash(self):
        rel = 'references/app-card-rules.md'
        p = self.root / SKILL / rel
        p.write_text(p.read_text().replace('## 照錄音口徑開獎與入帳（R075）', '## removed'))
        self.edit_manifest(lambda m: m['sha256'].__setitem__(rel, hashlib.sha256(p.read_bytes()).hexdigest()))
        self.assertNotEqual(self.check().returncode, 0)

    def test_unlisted_reference_rejected(self):
        (self.root / SKILL / 'references/extra.md').write_text('unreviewed instructions')
        self.assertNotEqual(self.check().returncode, 0)

    def test_version_mismatch_rejected_even_after_rehash(self):
        p = self.root / SKILL / 'SKILL.md'
        p.write_text(p.read_text().replace('版本 0.7.1', '版本 0.7.2'))
        self.edit_manifest(lambda m: m['sha256'].__setitem__('SKILL.md', hashlib.sha256(p.read_bytes()).hexdigest()))
        self.assertNotEqual(self.check().returncode, 0)

    def test_package_is_reproducible_and_root_has_only_skill_and_references(self):
        outputs = [self.root / 'a.zip', self.root / 'b.zip']
        for output in outputs:
            result = subprocess.run(['python3', str(PACK), '--root', str(self.root), '--output', str(output)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(outputs[0].read_bytes(), outputs[1].read_bytes())
        with zipfile.ZipFile(outputs[0]) as z:
            self.assertIn('SKILL.md', z.namelist())
            self.assertTrue(all(n == 'SKILL.md' or n.startswith('references/') for n in z.namelist()))
            self.assertEqual(z.read('SKILL.md'), (self.root / SKILL / 'SKILL.md').read_bytes())

    def test_drift_blocks_packaging(self):
        p = self.root / SKILL / 'references/app-card-rules.md'
        p.write_text('outdated rules')
        output = self.root / 'bad.zip'
        result = subprocess.run(['python3', str(PACK), '--root', str(self.root), '--output', str(output)], capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse(output.exists())


if __name__ == '__main__':
    unittest.main()
