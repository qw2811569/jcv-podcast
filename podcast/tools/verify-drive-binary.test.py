#!/usr/bin/env python3
import sys
sys.dont_write_bytecode = True
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('verify_binary', Path(__file__).with_name('verify-drive-binary.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class Drive:
    def __init__(self, raw, producer):
        self.data = raw
        self.meta = {'id': 'binary-id', 'parent_ids': ['evidence-parent'],
                     'title': producer['file_name'], 'mime_type': producer['mime_type'], 'size': str(len(raw))}
        self.reads = 0
        self.fetches = 0
        self.after = None

    def metadata(self, ident):
        self.reads += 1
        return copy.deepcopy(self.after if self.reads > 1 and self.after is not None else self.meta)

    def raw(self, meta):
        self.fetches += 1
        return self.data


class BinaryProof(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.out = Path(self.temp.name) / 'receipt'
        self.raw = bytes(range(256)) * 257  # 65,792 bytes, including NUL and invalid UTF-8.
        self.producer = {'schema': 'binary-producer/v1', 'file_name': 'test.bin',
                         'mime_type': 'application/octet-stream', 'bytes': len(self.raw),
                         'sha256': hashlib.sha256(self.raw).hexdigest()}
        self.drive = Drive(self.raw, self.producer)

    def run_verify(self):
        return m.verify('binary-id', 'evidence-parent', self.producer, self.out, self.drive)

    def test_raw_roundtrip_preserves_every_byte(self):
        result = self.run_verify()
        self.assertEqual(result['status'], 'PASS_INDEPENDENT_RAW')
        self.assertEqual((self.out / 'original.bin').read_bytes(), self.raw)
        self.assertEqual(result['raw_sha256'], self.producer['sha256'])
        self.assertEqual(self.drive.reads, 2)
        self.assertEqual(json.loads((self.out / 'readback.json').read_text()), result)

    def test_claimed_sha_is_never_sufficient(self):
        self.producer['sha256'] = 'a' * 64
        result = self.run_verify()
        self.assertEqual(result['error'], 'RAW_SHA256_MISMATCH')
        self.assertEqual(result['status'], 'FAIL')
        self.assertEqual((self.out / 'original.bin').read_bytes(), self.raw)

    def test_metadata_mismatch_prevents_fetch(self):
        cases = [('id', 'other', 'ID'), ('parent_ids', ['other'], 'PARENT'),
                 ('mime_type', 'application/vnd.google-apps.document', 'MIME'),
                 ('title', 'renamed', 'NAME'), ('size', '42', 'SIZE'), ('size', True, 'SIZE_INVALID')]
        for index, (key, value, error) in enumerate(cases):
            with self.subTest(key=key, value=value):
                drive = Drive(self.raw, self.producer)
                drive.meta[key] = value
                result = m.verify('binary-id', 'evidence-parent', self.producer,
                                  Path(self.temp.name) / str(index), drive)
                self.assertEqual(result['status'], 'FAIL')
                self.assertIn(error, result['error'])
                self.assertEqual(drive.fetches, 0)

    def test_truncated_download_preserved_as_failure(self):
        self.drive.data = self.raw[:-1]
        self.assertEqual(self.run_verify()['error'], 'RAW_BYTES_MISMATCH')

    def test_metadata_drift_between_reads_fails(self):
        self.drive.after = {**self.drive.meta, 'parent_ids': ['evidence-parent', 'new-parent']}
        self.assertEqual(self.run_verify()['error'], 'DRIVE_METADATA_CHANGED')

    def test_existing_evidence_not_overwritten(self):
        self.run_verify()
        before = (self.out / 'readback.json').read_bytes()
        with self.assertRaises(FileExistsError):
            self.run_verify()
        self.assertEqual(before, (self.out / 'readback.json').read_bytes())

    def test_bad_producer_rejected_before_network(self):
        for field, value in [('schema', None), ('file_name', '../bad'), ('mime_type', 'application/vnd.google-apps.document'),
                             ('bytes', True), ('bytes', m.LIMIT + 1), ('bytes', 0), ('sha256', 'fake')]:
            with self.subTest(field=field):
                bad = {**self.producer, field: value}
                with self.assertRaises(ValueError):
                    m.verify('binary-id', 'evidence-parent', bad, self.out, self.drive)
                self.assertEqual(self.drive.reads, 0)

    def test_transport_error_does_not_leak_opaque_text(self):
        def broken(meta):
            raise RuntimeError('url?credential=SECRET')
        self.drive.raw = broken
        self.assertEqual(self.run_verify()['error'], 'RuntimeError')
        self.assertNotIn('SECRET', (self.out / 'readback.json').read_text())


if __name__ == '__main__':
    unittest.main()
