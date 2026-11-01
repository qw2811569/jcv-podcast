import sys
sys.dont_write_bytecode = True
import hashlib, importlib.util, tempfile, unittest
from pathlib import Path
spec = importlib.util.spec_from_file_location('receive_drive', Path(__file__).with_name('receive-drive-drafts.py'))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)

class FakeDrive:
    def metadata(self, ident):
        if ident == 'bad': raise RuntimeError('not found')
        return {'id': ident, 'title': m.NAMES[int(ident)], 'mime_type': 'text/markdown', 'parent_ids': ['revision']}
    def raw(self, meta): return ('來源：raw original\r\n' + meta['title'] + '\n').encode()
    def listing(self, ident): return {'files': [{'id': 'unexpected', 'title': 'other.md'}]}

class ReceiveTest(unittest.TestCase):
    def test_missing_one_and_listing_mismatch_still_saves_other_originals(self):
        with tempfile.TemporaryDirectory() as directory:
            target, receipt = m.receive('ep68', {m.NAMES[0]: '0', m.NAMES[1]: 'bad'}, directory, FakeDrive(), 'revision')
            self.assertFalse(receipt['complete']); self.assertEqual(len(receipt['files']), 1)
            raw = FakeDrive().raw(FakeDrive().metadata('0'))
            self.assertEqual((target / m.NAMES[0]).read_bytes(), raw)
            self.assertEqual(receipt['files'][0]['sha256'], hashlib.sha256(raw).hexdigest())
            self.assertGreaterEqual(len(receipt['warnings']), 3)
    def test_all_three_raw_bytes_and_unique_receipt_directories(self):
        with tempfile.TemporaryDirectory() as directory:
            ids = dict(zip(m.NAMES, ['0', '1', '2']))
            a, receipt = m.receive('ep68', ids, directory, FakeDrive())
            b, _ = m.receive('ep68', ids, directory, FakeDrive())
            self.assertNotEqual(a, b); self.assertTrue(receipt['complete'])
            self.assertEqual(receipt['registryWrites'], 0)
    def test_duplicate_and_dryrun_do_not_claim_three_drafts(self):
        with tempfile.TemporaryDirectory() as directory:
            _, duplicate = m.receive('ep68', dict.fromkeys(m.NAMES, '0'), directory, FakeDrive())
            _, dryrun = m.receive('ep68', dict(zip(m.NAMES, ['0', '1', '2'])), directory, FakeDrive(), dryrun=True)
            self.assertFalse(duplicate['complete']); self.assertFalse(dryrun['complete'])
    def test_manual_intake_uses_native_listing_rules_and_keeps_provenance(self):
        spec = importlib.util.spec_from_file_location('adapter_test_helpers', Path(__file__).with_name('drive-native-adapter.test.py'))
        helpers = importlib.util.module_from_spec(spec); spec.loader.exec_module(helpers)
        drive = m.ReadonlyDrive(helpers.FakeServer({'files': []}))
        try:
            with tempfile.TemporaryDirectory() as directory:
                _, receipt = m.receive('ep68', {}, directory, drive, 'outbox', dryrun=True)
                self.assertEqual(receipt['revision_listing']['completeness'], 'below_top_k_no_flags')
                self.assertFalse(receipt['complete'])
                self.assertFalse(any('listing unavailable' in warning for warning in receipt['warnings']))
        finally: drive.close()

    def test_output_escape_and_tool_error_are_rejected(self):
        with self.assertRaises(ValueError): m.receive('../canonical', {}, '/tmp', FakeDrive())
        with self.assertRaises(RuntimeError): m.unwrap({'isError': True})

if __name__ == '__main__': unittest.main()
