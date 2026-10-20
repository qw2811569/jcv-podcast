"""Local bootstrap contract; all provider and folder inputs are synthetic."""
import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

P = Path(__file__).resolve().parent
OPERATOR = P/'ep65-r8-b-drive-bootstrap.py'


class BootstrapTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.binary = self.base/'rclone'
        self.binary.write_text('#!/bin/sh\nprintf executed > "'+str(self.base/'executed')+'"\nexit 99\n')
        self.binary.chmod(0o700)
        self.auth = self.base/'auth.conf'
        self.auth.write_text('SYNTHETIC_SECRET_MUST_NOT_APPEAR')
        self.output = self.base/'config.json'
        self.url = 'https://drive.google.com/drive/folders/SYNTHETIC_FOLDER_12345'

    def run_operator(self, url=None, extra=()):
        self.assertTrue(OPERATOR.is_file(), 'owner URL bootstrap operator is missing')
        result = subprocess.run([sys.executable, '-I', str(OPERATOR), '--folder-url', url or self.url,
            '--output', str(self.output), '--remote', 'existing', '--rclone-bin', str(self.binary),
            '--rclone-config', str(self.auth), *extra], capture_output=True, text=True)
        self.assertNotIn(self.auth.read_text(), result.stdout+result.stderr)
        self.assertEqual(result.stderr, '')
        self.assertFalse((self.base/'executed').exists(), 'bootstrap must never execute provider')
        return result.returncode, json.loads(result.stdout)

    def test_shared_owner_url_becomes_original_consumer_config(self):
        code, result = self.run_operator('https://drive.google.com/drive/u/0/folders/SYNTHETIC_FOLDER_12345?usp=sharing')
        self.assertEqual(code, 0, result)
        config = json.loads(self.output.read_bytes())
        self.assertEqual(config['folder_id'], 'SYNTHETIC_FOLDER_12345')
        self.assertEqual(config['folder_url'], self.url)
        spec = importlib.util.spec_from_file_location('real_delivery', P/'ep65-reading-delivery.py')
        delivery = importlib.util.module_from_spec(spec); spec.loader.exec_module(delivery)
        self.assertEqual(delivery.d.config_at(str(self.output), result['config_sha256']), config)
        self.assertFalse(result['uploaded']); self.assertFalse(result['formal'])
        self.assertFalse(result['provider_verified']); self.assertFalse(result['app_read_verified'])
        self.assertTrue(result['provider_files_present'])
        fixture_spec = importlib.util.spec_from_file_location('bootstrap_proof_fixture', P/'ep65-package-proof.test.py')
        fixture = importlib.util.module_from_spec(fixture_spec); fixture_spec.loader.exec_module(fixture)
        run = self.base/'synthetic-package'
        _, pin = fixture.build_run(run, extra={'ep65/source.pdf': b'%PDF-1.7\nSYNTHETIC'})
        reading = self.base/'reading'; delivery.r.prepare(run, pin, reading)
        prepared = delivery.prepare(SimpleNamespace(config=str(self.output), config_sha=result['config_sha256'],
            package_dir=str(run), package_sha=pin, reading_dir=str(reading), output_root=str(self.base/'delivery')))
        self.assertEqual(prepared['status'], 'PREPARED_NOT_UPLOADED')
        self.assertEqual(prepared['files'], len(list(reading.iterdir())))
        self.assertFalse(prepared['uploaded']); self.assertFalse(prepared['app_read_verified'])
        self.assertFalse((self.base/'executed').exists())

    def test_canonical_and_drive_link_urls_replay_without_rewriting(self):
        self.assertEqual(self.run_operator()[0], 0)
        before = self.output.read_bytes(), self.output.stat().st_mtime_ns
        code, result = self.run_operator(self.url+'?usp=drive_link')
        self.assertEqual(code, 0, result)
        self.assertEqual(result['status'], 'CONFIGURED_NOOP')
        self.assertEqual(before, (self.output.read_bytes(), self.output.stat().st_mtime_ns))

    def test_other_folder_cannot_overwrite_existing_config(self):
        self.assertEqual(self.run_operator()[0], 0)
        before = self.output.read_bytes(), self.output.stat().st_mtime_ns
        code, result = self.run_operator(self.url.replace('12345', '98765'))
        self.assertEqual((code, result['error']), (2, 'EXISTING_OUTPUT_CONFLICT'))
        self.assertEqual(before, (self.output.read_bytes(), self.output.stat().st_mtime_ns))

    def test_untrusted_or_ambiguous_urls_rejected_without_config(self):
        bad = [self.url.replace('https:', 'http:'), self.url.replace('drive.google.com', 'drive.google.com.evil'),
            self.url.replace('drive.google.com', 'user@drive.google.com'),
            self.url.replace('drive.google.com', 'drive.google.com:443'),
            self.url+'#fragment', self.url+'?usp=sharing&usp=drive_link', self.url+'?id=OTHER_FOLDER',
            self.url+'?resourcekey=SYNTHETIC_PRIVATE_KEY', self.url+'?usp=sharing&token=SYNTHETIC_SECRET',
            self.url+'/', self.url.replace('/folders/', '/folders/%2e%2e/'), self.url+'\n',
            self.url.replace('/drive/folders/', '/file/d/'), 'SYNTHETIC_FOLDER_12345']
        for url in bad:
            with self.subTest(url=url):
                code, result = self.run_operator(url)
                self.assertEqual((code, result['error']), (2, 'FOLDER_URL_INVALID'))
                self.assertFalse(self.output.exists())
                self.assertNotIn('SYNTHETIC_PRIVATE_KEY', json.dumps(result))
                self.assertNotIn('SYNTHETIC_SECRET', json.dumps(result))

    def test_missing_provider_refuses_local_activation(self):
        self.binary.unlink()
        code, result = self.run_operator()
        self.assertEqual((code, result['error']), (2, 'PROVIDER_UNAVAILABLE'))
        self.assertFalse(self.output.exists())

    def test_symlink_auth_and_non_executable_provider_rejected(self):
        self.binary.chmod(0o600)
        self.assertEqual(self.run_operator()[1]['error'], 'PROVIDER_UNAVAILABLE')
        self.binary.chmod(0o700)
        target = self.base/'real-auth'; self.auth.rename(target); self.auth.symlink_to(target)
        code, result = self.run_operator()
        self.assertEqual((code, result['error']), (2, 'SYMLINK_FORBIDDEN'))
        self.assertFalse(self.output.exists())


if __name__ == '__main__':
    unittest.main(verbosity=2)
