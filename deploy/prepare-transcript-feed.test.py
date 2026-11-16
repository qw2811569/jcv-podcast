#!/usr/bin/env python3
"""Offline preparation boundaries and exact baseline preservation."""
import sys
sys.dont_write_bytecode = True
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('prepare', HERE / 'prepare-transcript-feed.py')
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)


class PreparationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        configured = Path(os.environ.get('TMPDIR', '')).resolve()
        permitted = (Path('/var/tmp'), Path.home() / '.cache')
        if not any(configured.is_relative_to(base) and configured != base for base in permitted):
            raise RuntimeError('Set TMPDIR to a task directory in /var/tmp or ~/.cache first')
        # An unwritable TMPDIR makes gettempdir silently probe/fall back to
        # /tmp. Pass dir explicitly so failure preserves the requested boundary.
        cls.temp = tempfile.TemporaryDirectory(prefix='jp37-', dir=configured)
        cls.addClassCleanup(cls.temp.cleanup)
        cls.out = Path(cls.temp.name) / 'package'
        cls.result = p.prepare(HERE.parent, cls.out)

    def test_exact_scope_and_every_unchanged_row(self):
        delta = json.loads((self.out / 'manifest-diff.json').read_bytes())
        self.assertEqual(self.result['counts'], {'changed': 3, 'added': 5, 'removed': 0, 'unchanged': 462})
        before = json.loads(p.blob(HERE.parent, p.BASE, p.MANIFEST))
        after = json.loads((self.out / 'manifest.json').read_bytes())
        old = {r['path']: r for r in before['files']}
        new = {r['path']: r for r in after['files']}
        for row in delta['unchanged']:
            self.assertEqual(old[row['path']], new[row['path']])
        self.assertEqual({k: v for k, v in before.items() if k != 'files'},
                         {k: v for k, v in after.items() if k != 'files'})

    def test_delta_archive_contains_only_the_eight_authorized_files_and_manifest(self):
        with tarfile.open(self.out / 'formal-delta.tar.gz') as archive:
            self.assertEqual(set(archive.getnames()), {*p.UPDATED, *p.ADDED, p.READER, p.MANIFEST})
            self.assertTrue(all(x.isfile() for x in archive.getmembers()))
        self.assertFalse((self.out / '.podcast-local.json').exists())
        fragment = json.loads((self.out / 'postrecord-drive.fragment.json').read_bytes())
        self.assertIs(fragment['postrecord_drive']['enabled'], False)

    def test_reader_keeps_baseline_required_inputs_rule(self):
        with tarfile.open(self.out / 'runtime.tar.gz') as archive:
            raw = archive.extractfile(p.READER).read()
        self.assertIn(b'add(relative, expected=ref, required=True)', raw)
        self.assertNotIn(b'required=entry[', raw)
        patch = (self.out / 'formal-reader-narrow.patch').read_bytes()
        self.assertEqual(p.apply_hunks(p.blob(HERE.parent, p.BASE, p.READER), patch), raw)
        self.assertNotEqual(raw, p.blob(HERE.parent, p.SOURCE, p.READER))

    def test_default_start_is_five_and_parameter_rejects_bad_time_before_writing(self):
        raw = (self.out / 'units/jcv-podcast-transcript-drive.timer').read_bytes()
        self.assertIn(b'05:00:00 Asia/Taipei', raw)
        self.assertIn(b'Persistent=false', raw)
        for bad in ('24:00', '5:00', '05:60', '05:00\nExecStart=bad'):
            absent = Path(self.temp.name) / 'bad-time'
            with self.assertRaisesRegex(ValueError, 'START_TIME'):
                p.prepare(HERE.parent, absent, bad)
            self.assertFalse(absent.exists())

    def test_existing_directory_and_symlink_are_never_overwritten(self):
        before = (self.out / 'seal.json').read_bytes()
        with self.assertRaises(FileExistsError):
            p.prepare(HERE.parent, self.out)
        self.assertEqual(before, (self.out / 'seal.json').read_bytes())
        link = Path(self.temp.name) / 'link'
        link.symlink_to(self.out, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, 'SYMLINK_DENIED'):
            p.prepare(HERE.parent, link / 'child')

    def test_patch_refuses_changed_or_ambiguous_context(self):
        patch = b'@@ -1 +1 @@\n-old\n+new\n'
        with self.assertRaisesRegex(ValueError, 'CONTEXT_NOT_UNIQUE'):
            p.apply_hunks(b'other\n', patch)
        with self.assertRaisesRegex(ValueError, 'CONTEXT_NOT_UNIQUE'):
            p.apply_hunks(b'old\nold\n', patch)

    def test_all_sealed_artifacts_match(self):
        seal = json.loads((self.out / 'seal.json').read_bytes())
        for name, expected in seal['artifacts'].items():
            self.assertEqual(p.sha((self.out / name).read_bytes()), expected)

    def test_archive_is_reproducible(self):
        a, b = Path(self.temp.name) / 'a.gz', Path(self.temp.name) / 'b.gz'
        p.archive(a, {'source.py': b'unchanged bytes\n'})
        p.archive(b, {'source.py': b'unchanged bytes\n'})
        self.assertEqual(a.read_bytes(), b.read_bytes())

    def test_child_refuses_unusable_tmpdir_without_selecting_another_directory(self):
        spec = importlib.util.spec_from_file_location('package_check', HERE / 'check-transcript-feed-package.py')
        checker = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(checker)
        bad = Path(self.temp.name) / 'not-a-directory'
        bad.write_text('preserve')
        fallback = Path(self.temp.name) / 'otherwise-writable'
        fallback.mkdir()
        # Constrain the stdlib's fallback candidates so even a regression cannot
        # touch the forbidden /tmp checkout while demonstrating the boundary.
        code = ("tempfile._candidate_tempdir_list=lambda: [" + repr(str(fallback)) + "]; "
                "print(tempfile.mkdtemp())")
        env = {**os.environ, 'TMPDIR': str(bad)}
        before = subprocess.run([sys.executable, '-B', '-c', 'import tempfile; ' + code],
                                env=env, capture_output=True, text=True)
        self.assertEqual(before.returncode, 0, before.stderr)
        self.assertTrue(Path(before.stdout.strip()).is_relative_to(fallback))
        after = subprocess.run(checker.strict_python(code), env=env, capture_output=True, text=True)
        self.assertNotEqual(after.returncode, 0)
        self.assertIn('NotADirectoryError', after.stderr)
        self.assertEqual(bad.read_text(), 'preserve')


if __name__ == '__main__':
    unittest.main(verbosity=2)
