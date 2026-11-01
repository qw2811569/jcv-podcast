import sys
sys.dont_write_bytecode = True
import base64, importlib.util, json, tempfile, unittest
from pathlib import Path

class FakeServer:
    def __init__(self, page=None, schema=None):
        self.page = page if page is not None else {'files': [{'id': 'one', 'title': 'ep67'}], 'complete': True}
        self.schema = schema or {'properties': {'url': {'type': 'string'}, 'top_k': {
            'type': 'integer', 'default': 100, 'description': 'Maximum number of items to scan in the folder. Parameter name is `top_k`.'}}}
        self.thread_id = 'ephemeral'; self.closed = False; self.calls = []
    def open(self): return self
    def inventory(self):
        return [{'name': 'codex_apps', 'tools': {n: {'name': n, 'inputSchema': self.schema if n.endswith('list_folder') else {}}
                for n in ['google_drive.list_folder', 'google_drive.get_file_metadata', 'google_drive.fetch']}}]
    def rpc(self, method, params, timeout):
        self.calls.append((method, params))
        assert method == 'mcpServer/tool/call'
        name, args = params['tool'], params['arguments']
        if name.endswith('list_folder'):
            assert args == {'url': 'https://drive.google.com/drive/folders/outbox', 'top_k': 100}
            return {'isError': False, 'structuredContent': self.page}
        if name.endswith('get_file_metadata'):
            return {'structuredContent': {'id': args['fileId'], 'mime_type': 'text/markdown', 'url': 'https://drive.google.com/file/d/one/view'}}
        return {'structuredContent': {'b64_string': base64.b64encode(b'original\n').decode(), 'file_size_bytes': 9}}
    def close(self): self.closed = True

def load():
    source = Path(__file__).parent / 'lib/drive-native-adapter.py'
    if not source.exists(): raise AssertionError('native adapter source absent')
    spec = importlib.util.spec_from_file_location('native_adapter', source)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m

class AdapterTests(unittest.TestCase):
    def test_complete_page_preserves_rows_and_original_bytes(self):
        m = load(); fake = FakeServer(); drive = m.NativeDrive(fake)
        page = drive.listing('outbox', page_token=None)
        self.assertEqual(page['files'], [{'id': 'one', 'title': 'ep67'}])
        self.assertIsNone(page['next_page_token'])
        self.assertEqual(page['completeness'], 'declared_complete')
        self.assertEqual(drive.raw(drive.metadata('one')), b'original\n')
        drive.close(); self.assertTrue(fake.closed)
    def test_empty_is_complete_but_full_page_stops(self):
        m = load()
        self.assertEqual(m.NativeDrive(FakeServer({'files': [], 'complete': True})).listing('outbox')['files'], [])
        with self.assertRaisesRegex(ValueError, 'LIST_LIMIT_REACHED'):
            m.NativeDrive(FakeServer({'files': [{}] * 100})).listing('outbox')
    def test_partial_flags_and_cursor_stop(self):
        m = load()
        for flag in ['has_more', 'hasMore', 'incomplete', 'incompleteSearch', 'next_page_token', 'nextPageToken', 'next_cursor', 'nextCursor']:
            with self.subTest(flag=flag), self.assertRaisesRegex(ValueError, 'LIST_INCOMPLETE'):
                m.NativeDrive(FakeServer({'files': [], flag: True})).listing('outbox')
        with self.assertRaisesRegex(ValueError, 'CURSOR_UNSUPPORTED'):
            m.NativeDrive(FakeServer()).listing('outbox', page_token='unexpected')
    def test_explicit_partial_or_truncated_page_never_becomes_complete(self):
        m = load()
        for flag in ('partial', 'truncated'):
            with self.subTest(flag=flag), self.assertRaisesRegex(ValueError, 'LIST_INCOMPLETE'):
                m.NativeDrive(FakeServer({'files': [], flag: True})).listing('outbox')

    def test_present_non_boolean_or_false_complete_is_blocked(self):
        m = load()
        for value in (None, False, 1, 'true'):
            page = {'files': []}
            page['complete'] = value
            with self.subTest(complete=value), self.assertRaisesRegex(ValueError, 'LIST_INCOMPLETE'):
                m.NativeDrive(FakeServer(page)).listing('outbox')

    def test_real_apps_files_only_shape_is_complete_without_inventing_declaration(self):
        page = json.loads((Path(__file__).parent.parent/'tests/fixtures/codex67-apps-list.json').read_text())
        self.assertEqual(set(page), {'files'})
        self.assertEqual(len(page['files']), 8)
        result = load().NativeDrive(FakeServer(page)).listing('outbox')
        self.assertEqual(result['files'], page['files'])
        self.assertEqual(result['completeness'], 'below_top_k_no_flags')
        self.assertNotIn('complete', result)

    def test_non_dict_rows_are_rejected(self):
        for row in (None, [], 'row', 1):
            with self.subTest(row=row), self.assertRaisesRegex(ValueError, 'LIST_INVALID_ROWS'):
                load().NativeDrive(FakeServer({'files': [row]})).listing('outbox')

    def test_unknown_schema_stops_and_closes_child(self):
        m = load(); fake = FakeServer(schema={'properties': {'top_k': {'default': 50}}})
        with self.assertRaisesRegex(ValueError, 'LIST_SCHEMA_UNVERIFIED'): m.NativeDrive(fake)
        self.assertTrue(fake.closed)
    def test_malformed_page_and_write_tool_rejected(self):
        m = load(); drive = m.NativeDrive(FakeServer({'files': None}))
        with self.assertRaisesRegex(ValueError, 'LIST_INVALID_ROWS'): drive.listing('outbox')
        with self.assertRaisesRegex(ValueError, 'READONLY_TOOL_ALLOWLIST'): drive.tool('google_drive.upload_file', {})

    def test_adapter_feeds_real_discover_and_preserves_all_three_originals(self):
        m=load()
        spec=importlib.util.spec_from_file_location('discovery_helpers',Path(__file__).with_name('discover-drive-deliveries.test.py'))
        helpers=importlib.util.module_from_spec(spec);spec.loader.exec_module(helpers)
        source=helpers.FakeDrive();source.revision(2)
        class Server(FakeServer):
            def rpc(self, method, params, timeout):
                args=params['arguments'];name=params['tool']
                if name.endswith('list_folder'):
                    ident=args['url'].rsplit('/',1)[1]
                    value={'files':[source.metadata(i) for i in source.children.get(ident,[])]}
                elif name.endswith('get_file_metadata'):value=source.metadata(args['fileId'])
                else:
                    ident=args['url'].split('/d/')[1].split('/')[0];raw=source.blobs[ident]
                    value={'b64_string':base64.b64encode(raw).decode(),'file_size_bytes':len(raw)}
                return {'isError':False,'structuredContent':value}
        drive=m.NativeDrive(Server())
        try:
            with tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp);selection=helpers.m.discover('ep67',root/'received',root/'state',drive)
                self.assertEqual(selection['selection_reason'],'LATEST_COMPLETE')
                receipt=json.loads(Path(selection['ready_receipts'][0]).read_bytes())
                self.assertTrue(receipt['complete']);self.assertEqual(len(receipt['files']),3)
                self.assertEqual(receipt['revision_listing']['completeness'], 'below_top_k_no_flags')
                for row in receipt['files']:self.assertEqual(Path(row['path']).read_bytes(),helpers.RAW[row['name']])
        finally:drive.close()

if __name__ == '__main__': unittest.main()
