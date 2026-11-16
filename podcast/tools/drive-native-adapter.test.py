import sys
sys.dont_write_bytecode = True
import base64, importlib.util, json, subprocess, tempfile, unittest
from pathlib import Path
from unittest.mock import patch

class FakeServer:
    def __init__(self, page=None, schema=None):
        self.page = page if page is not None else {'files': [{'id': 'one', 'title': 'ep67'}], 'complete': True}
        self.schema = schema or {'properties': {'url': {'type': 'string'}, 'top_k': {
            'type': 'integer', 'default': 100, 'description': 'Maximum number of items to scan in the folder. Parameter name is `top_k`.'}}}
        self.thread_id = 'ephemeral'; self.closed = False; self.calls = []
    def open(self): return self
    def inventory(self):
        search = {'properties': {'topn': {'type': 'integer'}, 'best_effort_fetch': {'type': 'boolean'},
            'special_filter_query_str': {'type': 'string'},
            'item_type': {'anyOf': [{'type': 'string', 'enum': ['image', 'document', 'folder']}, {'type': 'null'}]},
            'page_token': {'anyOf': [{'type': 'string'}, {'type': 'null'}]}}}
        return [{'name': 'codex_apps', 'tools': {n: {'name': n, 'inputSchema': self.schema if n.endswith('list_folder') else search if n.endswith('search') else {}}
                for n in ['google_drive.list_folder', 'google_drive.get_file_metadata', 'google_drive.fetch', 'google_drive.search']}}]
    def rpc(self, method, params, timeout):
        self.calls.append((method, params))
        assert method == 'mcpServer/tool/call'
        name, args = params['tool'], params['arguments']
        if name.endswith('list_folder'):
            assert args['url'] == 'https://drive.google.com/drive/folders/outbox'
            assert args['top_k'] in (100, 200, 400, 800, 1600)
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
    def test_native_transport_disables_auxiliary_mcp_only_in_its_own_child(self):
        original = subprocess.Popen; observed = []
        def child(argv, **kwargs):
            observed.append(argv)
            return original([sys.executable, '-c', 'import sys;sys.stdin.read()'], **kwargs)
        with patch('subprocess.Popen', side_effect=child):
            client = load().app_server()
            constructor = type(client)
            try:
                args = observed[-1]
                for name in ('codebase-memory-mcp', 'jcv_work_order_memory', 'notion', 'pi'):
                    self.assertIn('mcp_servers.'+name+'.enabled=false', args)
                self.assertNotIn('mcp_servers.codex_apps.enabled=false', args)
            finally:
                client.close();client.process.stdout.close();client.process.stderr.close()
            other = constructor()
            try:self.assertEqual(observed[-1], [other.argv[0], 'app-server', '--stdio'])
            finally:
                other.close();other.process.stdout.close();other.process.stderr.close()
    def test_500_files_with_provider_cap_find_every_request_through_filtered_pages(self):
        m = load()
        class CappedServer(FakeServer):
            def rpc(self, method, params, timeout):
                args = params['arguments']; self.calls.append(params)
                if params['tool'] == 'google_drive.list_folder':
                    return {'structuredContent': {'files': [{'id': str(i)} for i in range(100)]}}
                self.assert_search(args)
                offset = int(args.get('page_token', '0'))
                rows = [{'id': 'req-'+str(i), 'title': 'TOOL-20261113-new-'+str(i)+'.md',
                         'mime_type': 'text/markdown', 'parent_ids': ['outbox']} for i in range(500)]
                value = {'results': rows[offset:offset+100]}
                if offset+100 < len(rows): value['next_page_token'] = str(offset+100)
                return {'structuredContent': value}
            def assert_search(self, args):
                assert args['item_type'] == 'document'
                assert args['topn'] == 100 and args['best_effort_fetch'] is False
                assert "'outbox' in parents" in args['special_filter_query_str']
                assert "name contains 'TOOL-'" in args['special_filter_query_str']
        server = CappedServer(); drive = m.NativeDrive(server)
        # The old full-folder scanner cannot pass the provider's 100-file cap.
        with self.assertRaisesRegex(ValueError, 'LIST_SCAN_NO_PROGRESS_OR_DRIFT'): drive.listing('outbox')
        server.calls.clear()
        page = drive.search_listing('outbox', prefixes=('TOOL-', 'REQ-'))
        self.assertEqual({r['id'] for r in page['files']}, {'req-'+str(i) for i in range(500)})
        self.assertTrue(all(c['tool'] == 'google_drive.search' for c in server.calls))

    def test_search_fails_closed_on_cap_flags_repeated_cursor_or_duplicate_ids(self):
        m = load()
        class SearchServer(FakeServer):
            def rpc(self, method, params, timeout): return {'structuredContent': self.page}
        for page in [
            {'results': [], 'incompleteSearch': True},
            {'results': [], 'next_page_token': 'same'},
            {'results': [{'id': 'same'}, {'id': 'same'}]},
            {'results': [], 'next_page_token': 123},
        ]:
            with self.subTest(page=list(page)), self.assertRaises(ValueError):
                m.NativeDrive(SearchServer(page)).search_listing('outbox', prefixes=('TOOL-',))

    def test_search_requires_explicit_document_pagination_contract(self):
        m = load(); server = FakeServer(); drive = m.NativeDrive(server)
        drive.tools['google_drive.search']['inputSchema'] = {}
        with self.assertRaisesRegex(ValueError, 'SEARCH_SCHEMA_UNVERIFIED'):
            drive.search_listing('outbox', prefixes=('REQ-',))
        self.assertEqual(server.calls, [])

    def test_legacy_folder_readers_do_not_require_the_new_search_tool(self):
        m = load()
        class LegacyServer(FakeServer):
            def inventory(self):
                rows = super().inventory(); del rows[0]['tools']['google_drive.search']; return rows
        drive = m.NativeDrive(LegacyServer())
        self.assertEqual(drive.listing('outbox')['files'][0]['id'], 'one')
        with self.assertRaisesRegex(ValueError, 'SEARCH_SCHEMA_UNVERIFIED'):
            drive.search_listing('outbox', prefixes=('REQ-',))

    def test_empty_filtered_page_with_cursor_is_not_end_of_scan(self):
        m = load()
        last = {'id': 'last', 'title': 'REQ-20261113-last.md', 'mime_type': 'text/markdown', 'parent_ids': ['outbox']}
        class SearchServer(FakeServer):
            def rpc(self, method, params, timeout):
                return {'structuredContent': {'results': [last]} if params['arguments'].get('page_token')
                        else {'results': [], 'next_page_token': 'opaque'}}
        page = m.NativeDrive(SearchServer()).search_listing('outbox', prefixes=('REQ-',))
        self.assertEqual(page['files'], [last])

    def test_search_rejects_missing_metadata_or_ignored_parent_filter(self):
        m = load()
        row = {'id': 'one', 'title': 'REQ-20261113-new.md', 'mime_type': 'text/markdown', 'parent_ids': ['outbox']}
        class SearchServer(FakeServer):
            def rpc(self, method, params, timeout): return {'structuredContent': self.page}
        for patch in ({'title': None}, {'mime_type': None}, {'parent_ids': []}):
            with self.subTest(patch=patch), self.assertRaisesRegex(ValueError, 'SEARCH_METADATA_FILTER_DRIFT'):
                m.NativeDrive(SearchServer({'results': [{**row, **patch}]})).search_listing('outbox', prefixes=('REQ-',))

    def test_contains_search_superset_excludes_old_renamed_answers_without_blocking(self):
        m = load()
        row = {'id': 'one', 'title': 'ANS-20261113-new.md', 'mime_type': 'text/markdown', 'parent_ids': ['outbox']}
        old = {**row, 'id': 'old', 'title': '_old-ANS-20261113-new.md'}
        class SearchServer(FakeServer):
            def rpc(self, method, params, timeout): return {'structuredContent': {'results': [old, row]}}
        drive = m.NativeDrive(SearchServer())
        self.assertEqual(drive.search_listing('outbox', prefixes=('ANS-',))['files'], [row])
        self.assertEqual(drive.search_listing('outbox', names=(row['title'],))['files'], [row])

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
        with self.assertRaisesRegex(ValueError, 'LIST_SCAN_NO_PROGRESS_OR_DRIFT'):
            m.NativeDrive(FakeServer({'files': [{'id': str(i)} for i in range(100)]})).listing('outbox')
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


    def test_155_originals_expand_and_preserve_all_ids_without_cursor(self):
        m=load()
        class PagedServer(FakeServer):
            def rpc(self, method, params, timeout):
                args=params['arguments']; self.calls.append(args)
                return {'structuredContent':{'files':[{'id':str(i),'title':'original-'+str(i)} for i in range(min(args['top_k'],155))]}}
        server=PagedServer(); page=m.NativeDrive(server).listing('outbox')
        self.assertEqual(len(page['files']),155)
        self.assertEqual([c['top_k'] for c in server.calls],[100,200])
        self.assertEqual(len({r['id'] for r in page['files']}),155)
    def test_maximum_scan_and_partial_expansion_stop(self):
        m=load()
        class PagedServer(FakeServer):
            def rpc(self, method, params, timeout):
                limit=params['arguments']['top_k']
                return {'structuredContent':{'files':[{'id':str(i)} for i in range(limit)]}}
        with self.assertRaisesRegex(ValueError,'LIST_LIMIT_REACHED'): m.NativeDrive(PagedServer()).listing('outbox')
        rows=[{'id':str(i)} for i in range(100)]
        for value in [{'files':rows+[{'id':'new'}],'truncated':True}, {'files':rows[:-1]+[{'id':'new'}]}]:
            with self.assertRaises(ValueError): m.listing_scan(value,200,(100,rows))

class ListingNegativeTests(unittest.TestCase):
    def test_duplicate_ids_reject_even_below_limit(self):
        m=load()
        with self.assertRaisesRegex(ValueError,'LIST_INVALID_OR_DUPLICATE_IDS'):
            m.NativeDrive(FakeServer({'files':[{'id':'same'},{'id':'same'}]})).listing('outbox')
    def test_subset_drift_rejects_even_when_next_scan_makes_progress(self):
        m=load();prior=[{'id':str(i)} for i in range(100)]
        # 101 unique rows, but one old ID disappeared; progress alone is insufficient.
        following=prior[1:]+[{'id':'new-a'},{'id':'new-b'}]
        with self.assertRaisesRegex(ValueError,'LIST_SCAN_NO_PROGRESS_OR_DRIFT'):
            m.listing_scan({'files':following},200,(100,prior))
    def test_scan_limits_must_be_in_sequence_but_row_order_is_irrelevant(self):
        m=load();prior=[{'id':str(i)} for i in range(100)]
        following=list(reversed(prior))+[{'id':'new'}]
        self.assertEqual(m.listing_scan({'files':following},200,(100,prior)),'below_top_k_no_flags')
        for limit,previous in [(200,None),(400,(100,prior)),(100,(100,prior)),(1000,None)]:
            with self.subTest(limit=limit,previous=previous is not None),self.assertRaises(ValueError):
                m.listing_scan({'files':following},limit,previous)

if __name__ == '__main__': unittest.main()
