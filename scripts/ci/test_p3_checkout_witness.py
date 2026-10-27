import importlib.util
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('p3_checkout_witness', Path(__file__).with_name('p3-checkout-witness.py'))
witness = importlib.util.module_from_spec(spec)
spec.loader.exec_module(witness)


class CheckoutWitnessTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.repo = Path(self.tmp.name)
        self.git('init', '-q')
        self.git('config', 'user.name', 'P3 fixture')
        self.git('config', 'user.email', 'fixture@example.invalid')
        (self.repo/'normal.txt').write_text('original\n')
        (self.repo/'執行.sh').write_text('#!/bin/sh\nexit 0\n')
        (self.repo/'執行.sh').chmod(0o755)
        os.symlink('normal.txt', self.repo/'link')
        self.git('add', '.')
        self.git('commit', '-qm', 'fixture')
        self.head = self.git('rev-parse', 'HEAD').strip()
        self.env = {'GITHUB_REPOSITORY': 'qw2811569/jcv-podcast', 'GITHUB_JOB': 'fast',
                    'GITHUB_RUN_ID': '123', 'GITHUB_RUN_ATTEMPT': '1',
                    'P3_CHECK_RUN_ID': '456', 'P3_SOURCE_HEAD': self.head}

    def git(self, *args):
        return subprocess.run(['/usr/bin/git', *args], cwd=self.repo, check=True,
                              capture_output=True, text=True).stdout

    def collect(self):
        return witness.collect(self.repo, self.env)

    def test_real_checkout_rows_include_file_exec_and_link(self):
        identity, rows, seal = self.collect()
        self.assertEqual(identity['checkoutHead'], self.head)
        self.assertEqual(identity['sourceHead'], self.head)
        self.assertEqual({r['mode'] for r in rows}, {'100644', '100755', '120000'})
        self.assertEqual((seal['entries'], identity['check_run_id']), (3, 456))
        self.assertEqual(next(r for r in rows if r['path'] == 'link')['bytes'], len('normal.txt'))

    def test_real_merge_retains_source_parent_and_actual_checkout_identity(self):
        self.git('checkout', '-qb', 'candidate')
        (self.repo/'candidate.txt').write_text('candidate\n')
        self.git('add', '.')
        self.git('commit', '-qm', 'candidate')
        source = self.git('rev-parse', 'HEAD').strip()
        self.git('checkout', '--detach', self.head)
        self.git('merge', '--no-ff', '-m', 'merge fixture', source)
        self.env['P3_SOURCE_HEAD'] = source
        identity, _rows, _seal = self.collect()
        self.assertNotEqual(identity['checkoutHead'], source)
        self.assertEqual(len(identity['parents']), 2)
        self.assertIn(source, identity['parents'])

    def test_wrong_source_or_job_identity_refuses(self):
        for key, value in [('P3_SOURCE_HEAD', '0'*40), ('P3_CHECK_RUN_ID', ''),
                           ('GITHUB_RUN_ATTEMPT', '0'), ('GITHUB_JOB', 'other'),
                           ('GITHUB_REPOSITORY', 'other/repo')]:
            before = dict(self.env)
            self.env[key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                self.collect()
            self.env = before

    def test_real_content_type_and_exec_drift_refuse(self):
        path = self.repo/'normal.txt'
        path.write_text('changed!\n')
        with self.assertRaisesRegex(ValueError, 'CHECKOUT_BLOB_DRIFT'):
            self.collect()
        path.write_text('original\n')
        path.chmod(0o755)
        with self.assertRaisesRegex(ValueError, 'CHECKOUT_EXEC_MODE'):
            self.collect()
        path.chmod(0o644)
        path.unlink()
        os.symlink('/etc/hostname', path)
        with self.assertRaisesRegex(ValueError, 'CHECKOUT_FILE_TYPE'):
            self.collect()

    def test_file_and_total_bounds_refuse(self):
        original_file, original_total = witness.MAX_FILE, witness.MAX_TOTAL
        try:
            witness.MAX_FILE = 1
            with self.assertRaisesRegex(ValueError, 'CHECKOUT_FILE_BOUND'):
                self.collect()
            witness.MAX_FILE = original_file
            witness.MAX_TOTAL = 1
            with self.assertRaisesRegex(ValueError, 'CHECKOUT_TOTAL_BOUND'):
                self.collect()
        finally:
            witness.MAX_FILE, witness.MAX_TOTAL = original_file, original_total


if __name__ == '__main__':
    unittest.main()
