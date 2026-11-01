#!/usr/bin/env python3
import sys
sys.dont_write_bytecode = True
import copy
import base64
import hashlib
import importlib.util
import json
import io
from contextlib import redirect_stdout
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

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

    def test_unexpected_keyerror_preserves_failure_receipt(self):
        def broken(meta):
            raise KeyError('private-provider-field')
        self.drive.raw = broken
        self.assertEqual(self.run_verify()['error'], 'KeyError')
        self.assertEqual(json.loads((self.out / 'readback.json').read_text())['status'], 'FAIL')

    def test_native_adapter_rejects_bad_base64_and_wrong_raw_size(self):
        source = Path(__file__).parent / 'lib/drive-native-adapter.py'
        spec = importlib.util.spec_from_file_location('real_native', source)
        native = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(native)
        schema = {'properties': {'url': {'type': 'string'}, 'top_k': {
            'type': 'integer', 'default': 100, 'description': 'Maximum number of items to scan'}}}
        meta, raw = self.drive.meta, self.raw

        class Server:
            thread_id = 'fake'
            def open(self): return self
            def close(self): pass
            def inventory(self):
                return [{'name': 'codex_apps', 'tools': {name: {'name': name, 'inputSchema': schema}
                        for name in native.ALLOWED}}]
            def rpc(self, method, params, timeout):
                assert method == 'mcpServer/tool/call'
                assert params['tool'] in native.ALLOWED
                return {'structuredContent': meta if params['tool'].endswith('get_file_metadata') else self.response}

        for index, (encoded, size, code) in enumerate([
                ('not!base64', len(raw), 'Error'),
                (base64.b64encode(raw).decode(), len(raw) - 1, 'RAW_SIZE_MISMATCH_OR_LIMIT')]):
            with self.subTest(code=code):
                server = Server()
                server.response = {'b64_string': encoded, 'file_size_bytes': size}
                result = m.verify('binary-id', 'evidence-parent', self.producer,
                                  Path(self.temp.name) / ('native' + str(index)), native.NativeDrive(client=server))
                self.assertEqual(result['status'], 'FAIL')
                self.assertEqual(result['error'], code)

    def cli(self, producer=None, ident='binary-id', native_error=None):
        path = Path(self.temp.name) / 'producer.json'
        path.write_text(json.dumps(self.producer if producer is None else producer))
        output = io.StringIO()
        argv = ['verify-drive-binary.py', '--file-id', ident, '--parent', 'evidence-parent',
                '--producer', str(path), '--out', str(self.out)]
        with patch.object(sys, 'argv', argv), redirect_stdout(output), patch.object(
                m, 'native_drive', side_effect=native_error, return_value=self.drive):
            code = m.main()
        return code, json.loads(output.getvalue())

    def test_main_preverify_errors_have_exact_code_and_receipt(self):
        cases = [({'schema': 'unknown'}, 'binary-id', 'PRODUCER_SCHEMA'),
                 ({**self.producer, 'sha256': 'bad'}, 'binary-id', 'PRODUCER_SHA256'),
                 (self.producer, 'invalid/url', 'INVALID_DRIVE_ID')]
        for index, (producer, ident, error) in enumerate(cases):
            with self.subTest(error=error):
                self.out = Path(self.temp.name) / ('cli' + str(index))
                code, result = self.cli(producer, ident)
                self.assertEqual(code, 2)
                self.assertEqual(result['error'], error)
                self.assertEqual(json.loads((self.out / 'readback.json').read_text())['error'], error)

    def test_main_native_init_errors_have_exact_code_and_receipt(self):
        for index, error in enumerate([ValueError('READONLY_TOOLS_UNAVAILABLE'),
                                       ValueError('LIST_SCHEMA_UNVERIFIED'), KeyError('private')]):
            with self.subTest(error=error):
                self.out = Path(self.temp.name) / ('init' + str(index))
                code, result = self.cli(native_error=error)
                self.assertEqual(code, 2)
                expected = 'KeyError' if isinstance(error, KeyError) else str(error)
                self.assertEqual(result['error'], expected)
                self.assertEqual(json.loads((self.out / 'readback.json').read_text())['error'], expected)

    def test_main_close_error_is_failure_and_never_traceback(self):
        def broken(): raise KeyError('private')
        self.drive.close = broken
        code, result = self.cli()
        self.assertEqual(code, 2)
        self.assertEqual(result['close_error'], 'KeyError')

    def test_main_success_is_zero_and_closes_native_child(self):
        closed = []
        self.drive.close = lambda: closed.append(True)
        code, result = self.cli()
        self.assertEqual(code, 0)
        self.assertEqual(result['status'], 'PASS_INDEPENDENT_RAW')
        self.assertEqual(closed, [True])


if __name__ == '__main__':
    unittest.main()
