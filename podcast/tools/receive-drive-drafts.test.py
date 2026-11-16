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
    def test_three_method_review_sections_are_received_as_original_markdown(self):
        # Synthetic review: new prose fields must not become closed-schema errors.
        raw = ('# 合成自審樣本\r\n\r\n## 發想候選\r\n主命題候選與選擇理由。\r\n'
               '## 潤稿\r\n已做 1 輪，只改說法。\r\n'
               '## 查證\r\n總數 0，已查 0，未查 0；本樣本沒有事實主張。\r\n').encode('utf-8')
        class MethodDrive(FakeDrive):
            def raw(self, meta):
                return raw if meta['title'] == 'candidate-review.md' else super().raw(meta)
        with tempfile.TemporaryDirectory() as directory:
            target, receipt = m.receive('ep68', dict(zip(m.NAMES, ['0', '1', '2'])), directory, MethodDrive())
            self.assertTrue(receipt['complete'])
            self.assertEqual((target / 'candidate-review.md').read_bytes(), raw)
            row = next(r for r in receipt['files'] if r['name'] == 'candidate-review.md')
            self.assertEqual(row['bytes'], len(raw))
            self.assertEqual(row['sha256'], hashlib.sha256(raw).hexdigest())
            self.assertEqual(receipt['registryWrites'], 0)
            self.assertEqual(receipt['notionWrites'], 0)
    def test_cards_r0_readme_and_card_data_without_png_do_not_block_receive(self):
        spec = importlib.util.spec_from_file_location('discover_fixtures', Path(__file__).with_name('discover-drive-deliveries.test.py'))
        helpers = importlib.util.module_from_spec(spec); spec.loader.exec_module(helpers)
        drive = helpers.FakeDrive(); ids = drive.revision(3)
        drive.add('cards', 'cards', 'ep-folder', helpers.FOLDER)
        drive.add('cards-r0', 'r0', 'cards', helpers.FOLDER)
        drive.add('card-data', 'card-data.json', 'cards-r0', 'application/json', b'{"cards":[]}')
        drive.add('card-readme', 'README.md', 'cards-r0', 'text/markdown', b'PNG delivered in app')
        self.assertEqual({drive.metadata(i)['title'] for i in drive.children['cards-r0']}, {'README.md', 'card-data.json'})
        with tempfile.TemporaryDirectory() as directory:
            target, receipt = m.receive('ep67', ids, directory, drive, 'rev-3')
            self.assertTrue(receipt['complete'])
            self.assertEqual(receipt['notionWrites'], 0)
            self.assertEqual({row['name'] for row in receipt['files']}, set(m.NAMES))
            self.assertFalse(list(target.glob('*.png')))
            self.assertFalse(any(word in warning.lower() for warning in receipt['warnings']
                                 for word in ('cards', 'png', 'parent')), receipt['warnings'])

    def test_duplicate_and_dryrun_do_not_claim_three_drafts(self):
        with tempfile.TemporaryDirectory() as directory:
            _, duplicate = m.receive('ep68', dict.fromkeys(m.NAMES, '0'), directory, FakeDrive())
            _, dryrun = m.receive('ep68', dict(zip(m.NAMES, ['0', '1', '2'])), directory, FakeDrive(), dryrun=True)
            self.assertFalse(duplicate['complete']); self.assertFalse(dryrun['complete'])
    def test_manual_intake_uses_native_listing_rules_and_keeps_provenance(self):
        spec = importlib.util.spec_from_file_location('adapter_test_helpers', Path(__file__).with_name('drive-native-adapter.test.py'))
        helpers = importlib.util.module_from_spec(spec); spec.loader.exec_module(helpers)
        drive = m.ReadonlyDrive.__new__(m.ReadonlyDrive)
        drive.client = helpers.FakeServer({'files': []})
        try:
            with tempfile.TemporaryDirectory() as directory:
                _, receipt = m.receive('ep68', {}, directory, drive, 'outbox', dryrun=True)
                self.assertEqual(receipt['revision_listing']['completeness'], 'below_top_k_no_flags')
                self.assertFalse(receipt['complete'])
                self.assertFalse(any('listing unavailable' in warning for warning in receipt['warnings']))
        finally: drive.close()

    def test_manual_flagged_listing_warns_and_keeps_received_original(self):
        drive = m.ReadonlyDrive.__new__(m.ReadonlyDrive)
        drive.tool = lambda name, args: {'files': [], 'has_more': True}
        drive.metadata = FakeDrive().metadata
        drive.raw = FakeDrive().raw
        with tempfile.TemporaryDirectory() as directory:
            target, receipt = m.receive('ep68', {m.NAMES[0]: '0'}, directory, drive, 'revision')
            self.assertEqual(len(receipt['files']), 1)
            self.assertEqual((target/m.NAMES[0]).read_bytes(), FakeDrive().raw(FakeDrive().metadata('0')))
            self.assertTrue(any('listing unavailable' in warning for warning in receipt['warnings']))

    def test_legacy_raw_url_and_text_json_fallback_are_preserved(self):
        import base64, json
        drive = m.ReadonlyDrive.__new__(m.ReadonlyDrive)
        calls = []
        class Client:
            thread_id = 'legacy'
            def rpc(self, method, params, timeout):
                calls.append(params)
                return {'content': [{'type': 'text', 'text': json.dumps({
                    'b64_string': base64.b64encode(b'original\r\n').decode(), 'file_size_bytes': 10})}]}
        drive.client = Client()
        self.assertEqual(drive.raw({'mime_type': 'text/markdown', 'url': 'https://drive.google.com/file/d/legacy/view?usp=drivesdk'}), b'original\r\n')
        self.assertEqual(calls[0]['arguments']['url'], 'https://drive.google.com/file/d/legacy/view?usp=drivesdk')

    def test_output_escape_and_tool_error_are_rejected(self):
        with self.assertRaises(ValueError): m.receive('../canonical', {}, '/tmp', FakeDrive())
        with self.assertRaises(RuntimeError): m.unwrap({'isError': True})

if __name__ == '__main__': unittest.main()
