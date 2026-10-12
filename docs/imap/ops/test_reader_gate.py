import contextlib
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('reader_gate', Path(__file__).with_name('imap-reader-gate.py'))
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)


class BinaryStream(io.TextIOWrapper):
    def __init__(self, raw=b''):
        super().__init__(io.BytesIO(raw), encoding='utf-8')


class ReaderGateTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        gate.SITE = Path(self.temp.name) / 'site'
        self.release_id = '20261008-1930-01234567'
        self.folder = gate.SITE / 'releases' / self.release_id
        self.folder.mkdir(parents=True)
        self.packet = b'{"synthetic":"exact bytes"}\n'
        (self.folder / 'packet.json').write_bytes(self.packet)
        (self.folder / 'release.json').write_text(json.dumps({
            'releaseId': self.release_id, 'marketTradeDate': '2026-10-08',
            'files': {'packet.json': {'sha256': hashlib.sha256(self.packet).hexdigest()}}}))
        (gate.SITE / 'current').symlink_to(Path('releases') / self.release_id)
        (gate.SITE / 'status.json').write_text(json.dumps({'status': 'normal', 'activeReleaseId': self.release_id}))

    def invoke(self, command):
        stdin, stdout = BinaryStream(command), BinaryStream()
        with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(io.StringIO()):
            old_stdin, old_argv = gate.sys.stdin, gate.sys.argv
            gate.sys.stdin, gate.sys.argv = stdin, ['imap-reader-gate.py']
            try:
                gate.main()
                stdout.flush()
                return stdout.buffer.getvalue()
            finally:
                gate.sys.stdin, gate.sys.argv = old_stdin, old_argv

    def test_allowed_commands(self):
        self.assertEqual(self.invoke(f'packet {self.release_id}\n'.encode()), self.packet)
        self.assertEqual(json.loads(self.invoke(b'latest\n'))['releaseId'], self.release_id)
        self.assertEqual(json.loads(self.invoke(b'status\n'))['status'], 'normal')
        self.assertEqual(json.loads(self.invoke(f'release {self.release_id}\n'.encode()))['releaseId'], self.release_id)

    def test_unknown_injection_and_paths_rejected(self):
        for command in [b'bash\n', b'cat /etc/passwd\n', b'packet ../x\n', b'status; bash\n',
                        b'status\npacket ../x\n', b'status\r\n', b'status', b'x' * 129 + b'\n']:
            with self.subTest(command=command), self.assertRaises(SystemExit):
                self.invoke(command)

    def test_symlink_file_rejected(self):
        (self.folder / 'packet.json').unlink()
        (self.folder / 'packet.json').symlink_to(gate.SITE / 'status.json')
        with self.assertRaises(OSError):
            self.invoke(f'packet {self.release_id}\n'.encode())

    def test_current_escape_rejected(self):
        (gate.SITE / 'current').unlink()
        (gate.SITE / 'current').symlink_to(Path(self.temp.name))
        with self.assertRaises(SystemExit):
            self.invoke(b'latest\n')

    def test_symlink_release_directory_rejected(self):
        other = gate.SITE / 'other'
        self.folder.rename(other)
        self.folder.symlink_to(other)
        with self.assertRaises(OSError):
            self.invoke(f'packet {self.release_id}\n'.encode())

    def test_symlink_releases_parent_rejected(self):
        releases = gate.SITE / 'releases'
        other = gate.SITE / 'other'
        releases.rename(other)
        releases.symlink_to(other)
        with self.assertRaises(OSError):
            self.invoke(f'packet {self.release_id}\n'.encode())

    def test_corrupt_manifest_sha_rejected(self):
        (self.folder / 'packet.json').write_bytes(b'changed')
        with self.assertRaises(SystemExit):
            self.invoke(b'latest\n')

    def test_hardlink_file_rejected(self):
        os.link(self.folder / 'packet.json', gate.SITE / 'other-packet.json')
        with self.assertRaises(SystemExit):
            self.invoke(f'packet {self.release_id}\n'.encode())

    def test_fifo_rejected_without_blocking(self):
        (self.folder / 'packet.json').unlink()
        os.mkfifo(self.folder / 'packet.json')
        with self.assertRaises(SystemExit):
            self.invoke(f'packet {self.release_id}\n'.encode())


if __name__ == '__main__':
    unittest.main()
