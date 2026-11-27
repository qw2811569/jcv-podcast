"""Local fixtures. No models, systemd, network, production config or credentials."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import cer
import model


class Tests(unittest.TestCase):
    def test_config_changes_only_path_and_file_pins(self):
        home = Path('/fixture')
        before = {
            'mode': 'production-vm', 'recordingPreflight': {'sentinel': 1},
            'postrecord_drive': {'model': 'unchanged'}, 'postrecord': {
                'enabled': True, 'notion_append_enabled': True, 'first_auto_episode': 73,
                'backfill': [], 'model': str(home / '.cache/huggingface/hub' / model.OLD_MODEL),
                'model_files': {'large-v3': 'fixture'}, 'python': '/fixture/bin/python3',
            },
        }
        after = json.loads(model.render(json.dumps(before), home))
        self.assertTrue(after['postrecord']['model'].endswith('/snapshots/' + model.REV))
        self.assertEqual(after['postrecord']['model_files'], {n: h for n, _, h in model.files()})
        self.assertEqual(len(after['postrecord']['model_files']), 5)
        for key in ('model', 'model_files'):
            after['postrecord'][key] = before['postrecord'][key]
        self.assertEqual(before, after)
        before['postrecord']['backfill'] = ['ep69']
        with self.assertRaisesRegex(ValueError, 'JP99_POSTRECORD_DRIFT'):
            model.render(json.dumps(before), home)

    def test_model_verification_rejects_extra_missing_wrong_digest_and_symlink(self):
        pin = ('model.bin', 3, hashlib.sha256(b'abc').hexdigest())
        with tempfile.TemporaryDirectory() as tmp, patch.object(model, 'files', return_value=[pin]):
            p = Path(tmp).resolve()
            file = p / pin[0]
            with self.assertRaisesRegex(ValueError, 'DIRECTORY'):
                model.verify(p)
            file.write_bytes(b'abc')
            model.verify(p)
            file.write_bytes(b'xyz')
            with self.assertRaisesRegex(ValueError, 'SHA'):
                model.verify(p)
            file.write_bytes(b'a')
            with self.assertRaisesRegex(ValueError, 'SIZE'):
                model.verify(p)
            file.unlink()
            file.symlink_to('/dev/null')
            with self.assertRaisesRegex(ValueError, 'SIZE'):
                model.verify(p)
            (p / 'extra').touch()
            with self.assertRaisesRegex(ValueError, 'DIRECTORY'):
                model.verify(p)

    def test_cer_counts_substitutions_insertions_deletions(self):
        class Identity:
            def convert(self, text):
                return text

        self.assertEqual(cer.normalize(' 台積電，ＡＢＣ １２％。', Identity()), '台積電abc12')
        for ref, hyp, expected in [
            ('台積電', '台積店', 1), ('台積電', '', 3), ('', '台積電', 3),
            ('減碼五張', '加碼五百張', 2), ('不加碼', '不加碼', 0),
        ]:
            with self.subTest(ref=ref, hyp=hyp):
                self.assertEqual(cer.distance(ref, hyp), expected)


if __name__ == '__main__':
    unittest.main()
