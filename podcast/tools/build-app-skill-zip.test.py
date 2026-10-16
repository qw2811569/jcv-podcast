import importlib.util
import hashlib
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('build_skill', Path(__file__).with_name('build-app-skill-zip.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class BuildSkillTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.skill = self.root / 'jcv-host-script'
        (self.skill / 'references').mkdir(parents=True)
        (self.skill / 'SKILL.md').write_text('---\nname: jcv-host-script\ndescription: synthetic test\n---\n')
        raw = b'canonical reference fixture'
        (self.skill / 'references/rule.md').write_bytes(raw)
        (self.skill / 'references/source-manifest.json').write_text(json.dumps({
            'schema': 'jcv-skill-references/1', 'skill_id': 'jcv-host-script', 'skill_version': '0.1.0',
            'files': [{'path': 'references/rule.md', 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}]}))

    def test_reproducible_zip_and_no_overwrite(self):
        one = module.build(self.skill, self.root / 'one.zip')
        two = module.build(self.skill, self.root / 'two.zip')
        self.assertEqual(one['zip_sha256'], two['zip_sha256'])
        self.assertEqual(one['file_count'], 3)
        with self.assertRaises(FileExistsError):
            module.build(self.skill, self.root / 'one.zip')

    def test_reference_edit_stops_before_zip(self):
        (self.skill / 'references/rule.md').write_bytes(b'one word changed')
        with self.assertRaisesRegex(ValueError, 'REFERENCE_DRIFT'):
            module.build(self.skill, self.root / 'one.zip')
        self.assertFalse((self.root / 'one.zip').exists())

    def test_unlisted_and_symlink_rejected(self):
        extra = self.skill / 'references/extra.md'
        extra.write_text('extra')
        with self.assertRaisesRegex(ValueError, 'UNLISTED_FILE'):
            module.build(self.skill, self.root / 'one.zip')
        extra.unlink()
        rule = self.skill / 'references/rule.md'
        rule.unlink()
        rule.symlink_to(self.skill / 'SKILL.md')
        with self.assertRaisesRegex(ValueError, 'SYMLINK'):
            module.build(self.skill, self.root / 'one.zip')


if __name__ == '__main__':
    unittest.main()
