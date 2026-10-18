"""Offline sparse provider pin boundaries; never executes a provider or reads credentials."""
import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('distribution', Path(__file__).with_name('ep65-distribution.py'))
distribution = importlib.util.module_from_spec(spec); spec.loader.exec_module(distribution)
MIB = 1024 * 1024


class ProviderBinaryTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name)
        self.binary = self.base/'rclone'
        self.auth = self.base/'empty.conf'; self.auth.touch()
        self.config = {'rclone_binary': str(self.binary), 'rclone_config': str(self.auth)}

    def sparse(self, size):
        with self.binary.open('wb') as f:
            f.truncate(size)
        self.binary.chmod(0o700)

    def pin_and_reverify(self, size):
        self.sparse(size)
        try:
            provider = distribution.Rclone(self.config)
        except ValueError as error:
            self.fail(f'Expected {size}-byte provider pin to succeed: {error}')
        with self.binary.open('rb') as f:
            expected = hashlib.file_digest(f, 'sha256').hexdigest()
        self.assertEqual(provider.binary_sha256, expected)
        provider.verify_identity()
        return provider

    def test_above_64_mib_pins_and_reverifies(self):
        self.pin_and_reverify(64*MIB + 1)

    def test_exact_128_mib_pins_and_reverifies(self):
        self.pin_and_reverify(128*MIB)

    def test_above_128_mib_constructor_rejects(self):
        self.sparse(128*MIB + 1)
        with self.assertRaisesRegex(ValueError, '^FILE_INVALID_OR_TOO_LARGE$'):
            distribution.Rclone(self.config)

    def test_growth_above_128_mib_reverify_rejects(self):
        provider = self.pin_and_reverify(1)
        with self.binary.open('r+b') as f:
            f.truncate(128*MIB + 1)
        with self.assertRaisesRegex(ValueError, '^FILE_INVALID_OR_TOO_LARGE$'):
            provider.verify_identity()

    def test_same_size_tamper_rejects(self):
        provider = self.pin_and_reverify(64*MIB + 1)
        with self.binary.open('r+b') as f:
            f.write(b'X')
        with self.assertRaisesRegex(ValueError, '^PROVIDER_BINARY_DRIFT$'):
            provider.verify_identity()

    def test_auth_must_exist_and_be_regular(self):
        self.sparse(1); self.auth.unlink()
        for directory in (False, True):
            if directory:
                self.auth.mkdir()
            with self.assertRaisesRegex(ValueError, '^PROVIDER_UNAVAILABLE$'):
                distribution.Rclone(self.config)

    def test_auth_symlink_rejects(self):
        self.sparse(1); self.auth.unlink()
        target = self.base/'target.conf'; target.touch()
        self.auth.symlink_to(target)
        with self.assertRaisesRegex(ValueError, '^SYMLINK_FORBIDDEN$'):
            distribution.Rclone(self.config)


if __name__ == '__main__':
    unittest.main()
