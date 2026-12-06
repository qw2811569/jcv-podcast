import sys
sys.dont_write_bytecode = True
import configparser
import contextlib
import io
import datetime, hashlib, importlib.util, json, os, subprocess, tempfile, unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('drive_cycle', Path(__file__).with_name('drive-cycle.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class RootMetadataEvents(unittest.TestCase):
    def setUp(self):
        helper_spec = importlib.util.spec_from_file_location('root_metadata_fixture',
            Path(__file__).with_name('drive-agent-route.test.py'))
        self.helper = importlib.util.module_from_spec(helper_spec)
        helper_spec.loader.exec_module(self.helper)
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.ready, self.receipt, self.trace = self.helper.external_replay(Path(self.temp.name))
        fixture = json.loads((Path(__file__).parent / 'fixtures/jp19-root-metadata.json').read_text())
        self.roots = [{k: v for k, v in event.items() if k != 'source_event_index'}
                      for event in fixture['events']]

    def verify(self, events):
        trace = {**self.trace, 'events': events + self.trace['events']}
        self.helper.change_trace(self.receipt, trace)
        return m.verify_upload_receipt(self.ready, self.receipt)

    def test_jp19_root_metadata_before_file_events_passes(self):
        self.assertEqual(self.verify(self.roots)['status'], 'DONE')

    def test_known_method_root_absent_from_run_is_not_allowed(self):
        final = json.loads(Path(self.receipt['final_manifest_path']).read_bytes())
        final['method_candidates'] = []
        receipt = {**self.receipt, 'verified_methods': []}
        trace = {**self.trace, 'events': [self.roots[1]] + self.trace['events']}
        self.helper.change_trace(receipt, trace)
        with self.assertRaisesRegex(ValueError, 'EVENT_METADATA_OUTSIDE_SCOPE'):
            m.verify_upload_events(self.ready, receipt, final)

    def test_unknown_and_denied_folder_metadata_still_rejected(self):
        for ident in ('unknown-folder', *m.DENIED_FOLDERS):
            with self.subTest(ident=ident):
                event = json.loads(json.dumps(self.roots[0]))
                event['arguments']['fileId'] = event['result']['structuredContent']['id'] = ident
                with self.assertRaisesRegex(ValueError, 'EVENT_METADATA_OUTSIDE_SCOPE'):
                    self.verify([event])

    def test_root_metadata_requires_matching_id_folder_mime_and_read_only_arguments(self):
        for change, error in ((lambda e: e['result']['structuredContent'].update(id='wrong-id'),
                               'EVENT_METADATA_ID_MISMATCH'),
                              (lambda e: e['result']['structuredContent'].update(mime_type='text/plain'),
                               'EVENT_ROOT_FOLDER_METADATA_MISMATCH'),
                              (lambda e: e['arguments'].update(addParents='outside-folder'),
                               'EVENT_ROOT_FOLDER_METADATA_MISMATCH'),
                              (lambda e: e['result'].update(isError=True),
                               'EVENT_METADATA_ID_MISMATCH')):
            with self.subTest(error=error):
                event = json.loads(json.dumps(self.roots[0])); change(event)
                with self.assertRaisesRegex(ValueError, error):
                    self.verify([event])

    def test_root_and_outside_ids_cannot_be_updated(self):
        for ident in [e['arguments']['fileId'] for e in self.roots] + ['outside-file']:
            with self.subTest(ident=ident):
                event = {'tool': 'google_drive.update_file', 'arguments': {'fileId': ident},
                         'result': {'isError': False, 'structuredContent': {}}}
                with self.assertRaisesRegex(ValueError, 'EVENT_MUTATION_OUTSIDE_SCOPE_OR_REPEATED'):
                    self.verify(self.roots + [event])

    def test_unplanned_uploads_to_roots_and_outside_folders_still_rejected(self):
        for parent in [e['arguments']['fileId'] for e in self.roots] + ['outside-folder']:
            with self.subTest(parent=parent):
                event = {'tool': 'google_drive.upload_file',
                         'arguments': {'file_name': 'unplanned.txt', 'parent_folder_id': parent},
                         'result': {'isError': False, 'structuredContent': {'id': 'unplanned-file'}}}
                with self.assertRaisesRegex(ValueError, 'EVENT_UPLOAD_ID_MISMATCH'):
                    self.verify(self.roots + [event])


class UploadCompatibilityEvents(unittest.TestCase):
    def setUp(self):
        helper_spec = importlib.util.spec_from_file_location('compat_replay',
            Path(__file__).with_name('drive-agent-route.test.py'))
        self.helper = importlib.util.module_from_spec(helper_spec)
        helper_spec.loader.exec_module(self.helper)
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.ready, self.receipt, self.trace = self.helper.external_replay(Path(self.temp.name))
        self.shapes = json.loads((Path(__file__).parent / 'fixtures/jp22-event-shapes.json').read_text())['events']

    def verify(self):
        self.helper.change_trace(self.receipt, self.trace)
        return m.verify_upload_receipt(self.ready, self.receipt)

    def early_readback(self):
        import copy
        final = json.loads(Path(self.receipt['final_manifest_path']).read_bytes())
        row = final['files'][0]
        ident = self.receipt['verified_files'][0]['drive_id']
        events = self.trace['events']
        before = events[0]
        after = copy.deepcopy(before)
        before['result']['structuredContent']['files'] = [
            r for r in before['result']['structuredContent']['files'] if r['id'] != ident]
        upload = {'tool': 'google_drive.upload_file', 'arguments': {
            'file_uri': row['local_path'], 'file_name': row['file_name'],
            'parent_folder_id': row['folder_id'], 'mime_type': row['mime_type']},
            'result': {'isError': False, 'structuredContent': {'id': ident}}}
        at = next(i for i, e in enumerate(events) if e['tool'] == 'google_drive.get_file_metadata'
                  and e['arguments']['fileId'] == ident)
        events.insert(at, upload)
        events.insert(at + 3, after)  # upload → metadata → raw → complete listing, like JP-19 43–46.
        self.receipt['external_mutations'] += 1
        self.assertEqual([e['tool'] for e in events[at:at + 4]],
                         [e['tool'] for e in self.shapes if 43 <= e['source_event_index'] <= 46])
        return upload, events[at + 1], events[at + 2], after

    def expansion(self, count=None):
        import copy
        first = self.trace['events'][0]
        original = first['result']['structuredContent']['files']
        count = count or self.shapes[1]['row_count']
        rows = original + [{'id': 'extra-' + str(i), 'title': 'unused-' + str(i)}
                           for i in range(count - len(original))]
        first['result']['structuredContent'] = {'files': rows[:100]}
        second = copy.deepcopy(first)
        second['arguments']['top_k'] = self.shapes[1]['top_k']
        second['result']['structuredContent'] = {'files': rows}
        self.trace['events'].insert(1, second)
        return second

    def test_jp19_full_100_then_complete_157_of_200(self):
        self.expansion()
        self.assertEqual(self.verify()['status'], 'DONE')

    def test_expansion_still_full_or_flagged_is_rejected(self):
        second = self.expansion(200)
        with self.assertRaisesRegex(ValueError, 'EVENT_LIST_INCOMPLETE'):
            self.verify()
        second['result']['structuredContent']['files'].pop()
        second['result']['structuredContent']['truncated'] = True
        with self.assertRaisesRegex(ValueError, 'EVENT_LIST_INCOMPLETE'):
            self.verify()

    def test_jp19_upload_metadata_raw_then_listing_passes(self):
        self.early_readback()
        self.assertEqual(self.verify()['status'], 'DONE')

    def test_early_readback_requires_later_unique_id_evidence(self):
        _, _, _, after = self.early_readback()
        self.trace['events'].remove(after)
        with self.assertRaises(ValueError):
            self.verify()

    def test_early_readback_wrong_id_and_duplicate_name_rejected(self):
        import copy
        _, _, raw, after = self.early_readback()
        original = copy.deepcopy(self.trace)
        raw['arguments']['url'] = 'https://drive.google.com/file/d/foreign/view'
        with self.assertRaisesRegex(ValueError, 'EVENT_RAW_READBACK_MISSING'):
            self.verify()
        self.trace = copy.deepcopy(original)
        after = next(e for e in self.trace['events'][2:] if e['tool'] == 'google_drive.list_folder'
                     and e['arguments']['url'].endswith(m.INBOX_FOLDER))
        ident = self.receipt['verified_files'][0]['drive_id']
        row = next(r for r in after['result']['structuredContent']['files'] if r['id'] == ident)
        after['result']['structuredContent']['files'].append({**row, 'id': 'same-name-foreign'})
        with self.assertRaisesRegex(ValueError, 'MISSING_OR_DUPLICATE_NAME'):
            self.verify()
        self.trace = copy.deepcopy(original)
        after = next(e for e in self.trace['events'][2:] if e['tool'] == 'google_drive.list_folder'
                     and e['arguments']['url'].endswith(m.INBOX_FOLDER))
        next(r for r in after['result']['structuredContent']['files'] if r['id'] == ident)['id'] = 'wrong-id'
        with self.assertRaisesRegex(ValueError, 'MISSING_OR_DUPLICATE_NAME'):
            self.verify()

    def test_raw_response_id_must_match_requested_id(self):
        _, _, raw, _ = self.early_readback()
        raw['result']['structuredContent']['id'] = 'foreign'
        with self.assertRaisesRegex(ValueError, 'EVENT_RAW_READBACK_MISSING'):
            self.verify()

    def test_new_metadata_invalidates_provisional_raw(self):
        import copy
        _, metadata, _, after = self.early_readback()
        self.trace['events'].insert(self.trace['events'].index(after), copy.deepcopy(metadata))
        with self.assertRaisesRegex(ValueError, 'PACKET_PUBLISHED_BEFORE_RAW_READBACK'):
            self.verify()

    def test_packet_cannot_publish_before_early_readback_is_confirmed(self):
        _, _, _, after = self.early_readback()
        self.trace['events'].remove(after)
        self.trace['events'].append(after)
        with self.assertRaisesRegex(ValueError, 'PACKET_PUBLISHED_BEFORE_RAW_READBACK'):
            self.verify()

    def test_upload_identity_and_write_scope_stay_strict(self):
        import copy
        upload, _, _, _ = self.early_readback()
        original = copy.deepcopy(upload)
        for patch in ({'parent_folder_id': 'outside'}, {'parent_folder_id': next(iter(m.DENIED_FOLDERS))},
                      {'file_name': 'unplanned'}, {'file_uri': '/outside'}, {'addParents': 'outside'}):
            with self.subTest(patch=patch):
                upload['arguments'] = {**original['arguments'], **patch}
                with self.assertRaises(ValueError):
                    self.verify()
        upload['arguments'] = original['arguments']
        upload['result']['structuredContent']['id'] = 'foreign'
        with self.assertRaisesRegex(ValueError, 'EVENT_UPLOAD_ID_MISMATCH'):
            self.verify()


class CycleTest(unittest.TestCase):
    def test_local_missing_method_reaches_real_receipt_verifier_and_cannot_hide_reason(self):
        helper_spec=importlib.util.spec_from_file_location('local_method_route',Path(__file__).with_name('drive-agent-route.test.py'))
        helper=importlib.util.module_from_spec(helper_spec);helper_spec.loader.exec_module(helper)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            ready,delivered,_=helper.external_replay(root,missing_local_method='method/app-card-rules.md')
            self.assertEqual(m.verify_upload_receipt(ready,delivered)['status'],'DONE')
            final_path=Path(delivered['final_manifest_path']);final=json.loads(final_path.read_text())
            note=next(row for row in final['files'] if row['source']=='generated routing note')
            target=Path(note['local_path'])
            gap=final['method_gaps'][0]
            self.assertIn('本機 method 原件缺檔',gap['reason'])
            target.write_text(target.read_text().replace(gap['reason'],'reason hidden'))
            note.update(bytes=target.stat().st_size,sha256=helper.sha(target.read_bytes()))
            final_path.write_text(json.dumps(final))
            delivered['final_manifest_sha256']=helper.sha(final_path.read_bytes())
            for witness in delivered['verified_files']:
                if witness['local_path']==str(target): witness.update(bytes=note['bytes'],sha256=note['sha256'],readback_sha256=note['sha256'])
            with self.assertRaisesRegex(ValueError,'METHOD_GAPS_ROUTING_NOTE_MISSING'):
                m.verify_upload_receipt(ready,delivered)

    def test_status_same_id_update_is_allowed_in_both_feeds_but_originals_stay_immutable(self):
        helper_spec = importlib.util.spec_from_file_location('status_route_fixture', Path(__file__).with_name('drive-agent-route.test.py'))
        helper = importlib.util.module_from_spec(helper_spec); helper_spec.loader.exec_module(helper)
        import base64, copy
        for number in (1,2):
            with self.subTest(feed=number), tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp);ready,delivered,_=helper.external_replay(root,episode='ep70',date='2026-11-06',slot='fri')
                final=json.loads(Path(delivered['final_manifest_path']).read_text())
                packet=final['files'][-1];before=Path(packet['local_path']).read_bytes()
                final['feed_number']=number
                if number==1: before=(helper.FIXTURES/'ep67-packet.raw.json').read_bytes()
                if number==2:
                    final['previous_feed_packet_sha256']=helper.sha(before)
                    value=json.loads(before);value['feed_number']=2
                    raw=json.dumps(value).encode();Path(packet['local_path']).write_bytes(raw)
                    packet.update(bytes=len(raw),sha256=helper.sha(raw))
                    delivered['verified_files'][-1].update(bytes=len(raw),sha256=helper.sha(raw),readback_sha256=helper.sha(raw))
                status=root/'projected-status.json';status.write_bytes(b'{"schema":"feed-status/v1","attempts":[]}')
                row={'source':'generated feed status','local_path':str(status),'file_name':'feed-status.json',
                     'mime_type':'application/json','folder_id':m.INBOX_FOLDER,'operation':'update_or_create_unique',
                     'publish_last':False,'bytes':status.stat().st_size,'sha256':helper.sha(status.read_bytes())}
                final['files'].insert(-1,row)
                delivered['verified_files'].insert(-1,dict(local_path=str(status),drive_id='fixture-status',
                    bytes=row['bytes'],sha256=row['sha256'],readback_sha256=row['sha256']))
                witnesses=delivered['verified_files']+delivered['verified_methods']
                ids={r['local_path']:w['drive_id'] for r,w in zip(final['files']+final['method_candidates'],witnesses)}
                rows=final['files'][:-1]+final['method_candidates']+final['files'][-1:]
                trace=helper.upload_events(ready,rows,ids,before_packet=before)
                index=next(i for i,e in enumerate(trace['events']) if e['tool']=='google_drive.fetch' and '/fixture-status/' in e['arguments']['url'])
                fetch=copy.deepcopy(trace['events'][index]);meta=copy.deepcopy(trace['events'][index-1])
                trace['events'][index-1]['result']['structuredContent']['size']='2'
                trace['events'][index]['result']['structuredContent'].update(b64_string=base64.b64encode(b'{}').decode(),file_size_bytes=2)
                trace['events'][index+1:index+1]=[{'tool':'google_drive.update_file',
                    'arguments':{'fileId':'fixture-status','file_uri':str(status),'mime_type':'application/json'},
                    'result':{'isError':False,'structuredContent':{'id':'fixture-status'}}},meta,fetch]
                delivered['external_mutations']=2;helper.change_trace(delivered,trace)
                m.verify_upload_events(ready,delivered,final)
                row['source']='ep70/original.json'
                with self.assertRaisesRegex(ValueError,'EVENT_RAW_BYTES_MISMATCH|IMMUTABLE_SOURCE_UPDATE'):
                    m.verify_upload_events(ready,delivered,final)

    def test_environment_error_is_durable_before_any_collection_or_upload(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            with patch.object(m, 'require_development_host', side_effect=SystemExit('DEVELOPMENT_HOST_REQUIRED')):
                with self.assertRaisesRegex(SystemExit, 'DEVELOPMENT_HOST_REQUIRED'):
                    m.main(['--state-root',str(root/'state'),'--run-root',str(root/'runs')])
            rows=json.loads((root/'state/inbox/feed-status.json').read_text())['attempts']
            self.assertEqual([row['phase'] for row in rows], ['environment','environment'])
            self.assertEqual(rows[-1]['error'], 'DEVELOPMENT_HOST_REQUIRED')
            self.assertFalse(rows[-1]['unknown_write'])

    def method_fixture(self, root, names):
        folder = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
        rows = []
        for name in names:
            path = root / name
            path.write_bytes(b'local rule\n')
            rows.append({'file_name': name, 'folder_id': folder, 'local_path': str(path),
                         'bytes': 11, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'mime_type': 'text/markdown'})
        note = root / 'START-HERE.md'; note.write_text('original routing note\n')
        manifest = root / 'upload-manifest.json'
        manifest.write_text(json.dumps({'method_candidates': rows, 'files': [{
            'source': 'generated routing note', 'local_path': str(note), 'folder_id': '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ',
            'bytes': note.stat().st_size, 'sha256': hashlib.sha256(note.read_bytes()).hexdigest()}]}))
        return {'status': 'READY', 'episode': 'ep69', 'manifest': str(manifest),
                'manifest_sha256': hashlib.sha256(manifest.read_bytes()).hexdigest()}

    def remote(self, names, raw=b'local rule\n'):
        folder = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
        class ReadOnlyDrive:
            def listing(self, ident):
                assert ident == folder
                return {'files': [{'id': 'id-' + str(i), 'title': n} for i, n in enumerate(names)]}
            def metadata(self, ident):
                i = int(ident.split('-')[1])
                return {'id': ident, 'title': names[i], 'parent_ids': [folder], 'mime_type': 'text/markdown',
                        'raw_sha256': hashlib.sha256(b'local rule\n').hexdigest()}
            def raw(self, meta): return raw
            def close(self): pass
        return ReadOnlyDrive()

    def test_required_method_gate_blocks_before_any_upload_even_without_brief(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); ready = self.method_fixture(root, ['editorial-method.md'])
            mutations = []
            with patch.object(m, 'native_drive', return_value=self.remote([]), create=True):
                result = m.execute_once(root / 'state', 'slot', {}, lambda: ready,
                    lambda r: mutations.append('inbox write') or {'status': 'DONE', 'episode': 'ep69'})
            self.assertEqual(result['status'], 'STOPPED')
            self.assertEqual(mutations, [])
            self.assertIn('METHOD_EXISTING_UNIQUE_REQUIRED', result['reason'])

    def test_method_preflight_retries_transport_reads_then_uploads_once(self):
        for seam in ('listing', 'metadata', 'raw'):
            with self.subTest(seam=seam), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); ready = self.method_fixture(root, ['editorial-method.md'])
                drive = self.remote(['editorial-method.md']); original = getattr(drive, seam)
                uploads = []
                with patch.object(drive, seam, side_effect=[TimeoutError('temporary read'),
                        original(m.METHOD_FOLDER if seam == 'listing' else 'id-0' if seam == 'metadata'
                                 else {'id': 'id-0'})]) as read, \
                        patch.object(m, 'native_drive', return_value=drive), patch.object(m.time, 'sleep') as sleep:
                    result = m.execute_once(root / 'state', 'slot', {}, lambda: ready,
                        lambda packet: uploads.append(packet) or {'status': 'DONE', 'episode': 'ep69'})
                self.assertEqual(result['status'], 'DONE')
                self.assertEqual(read.call_count, 2)
                sleep.assert_called_once_with(0.25)
                self.assertEqual(len(uploads), 1)

    def test_method_preflight_three_transport_errors_stop_with_named_stage(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); ready = self.method_fixture(root, ['editorial-method.md'])
            uploads = []
            with patch.object(m, 'native_drive', side_effect=RuntimeError('BOUNDED_RPC_METADATA_DEADLINE')) as read, \
                    patch.object(m.time, 'sleep') as sleep:
                result = m.execute_once(root / 'state', 'slot', {}, lambda: ready, uploads.append)
            self.assertEqual((result['status'], result['stage']), ('STOPPED', 'method_preflight'))
            self.assertEqual(read.call_count, 3)
            self.assertEqual([call.args[0] for call in sleep.call_args_list], [0.25, 0.5])
            self.assertEqual(uploads, [])
            saved = json.loads((root / 'state/slot.json').read_text())
            self.assertEqual(saved['stage'], 'method_preflight')
            self.assertEqual(m.execute_once(root / 'state', 'slot', {}, lambda: ready, uploads.append)['status'], 'ALREADY_STOPPED')

    def test_method_preflight_deterministic_errors_do_not_retry(self):
        for message in ('LIST_INCOMPLETE', 'LIST_LIMIT_REACHED', 'METHOD_EXISTING_UNIQUE_REQUIRED',
                        'METHOD_LOCAL_BYTES_DRIFT', 'DRIVE_TOOL_ERROR', 'RPC_ERROR_CODE_-32602'):
            with self.subTest(message=message), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); ready = self.method_fixture(root, ['editorial-method.md'])
                error = RuntimeError(message) if message.startswith('RPC_') else ValueError(message)
                with patch.object(m, 'native_drive', side_effect=error) as read, \
                        patch.object(m.time, 'sleep') as sleep:
                    result = m.execute_once(root / 'state', 'slot', {}, lambda: ready, self.fail)
                self.assertEqual((result['status'], result['stage']), ('STOPPED', 'method_preflight'))
                self.assertEqual(read.call_count, 1)
                sleep.assert_not_called()

    def test_native_raw_bytes_override_claimed_sha_and_gate_reaches_upload(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); ready = self.method_fixture(root, ['editorial-method.md'])
            seen = []
            def upload(r):
                seen.append(r['method_plan']['methods'][0])
                return {'status': 'DONE', 'episode': 'ep69'}
            with patch.object(m, 'native_drive', return_value=self.remote(['editorial-method.md'], b'old remote rule'), create=True):
                result = m.execute_once(root / 'state', 'slot', {}, lambda: ready, upload)
            self.assertEqual(result['status'], 'DONE')
            self.assertEqual(seen[0]['operation'], 'update')
            self.assertEqual(seen[0]['before_sha256'], hashlib.sha256(b'old remote rule').hexdigest())
            self.assertEqual(Path(seen[0]['before_path']).read_bytes(), b'old remote rule')

    def test_missing_three_new_rules_delivers_packet_and_durable_done_with_gaps(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            names = ['app-card-rules.md', 'app-writing-rules.md', 'delivery-contract.md']
            ready = self.method_fixture(root, ['editorial-method.md', *names])
            original = Path(ready['manifest']).read_bytes(); uploads = []
            def upload(r):
                manifest = json.loads(Path(r['manifest']).read_bytes())
                self.assertEqual([g['file_name'] for g in manifest['method_gaps']], names)
                note = Path(manifest['files'][0]['local_path']).read_text()
                self.assertIn('規則未接線', note)
                for name in names: self.assertIn(name, note)
                first_screen = note.split('## 固定單元必備原件')[0]
                for name in names: self.assertIn(name, first_screen)
                self.assertFalse(manifest['research_ready'])
                uploads.append(r)
                return {'status': 'DONE', 'episode': 'ep69'}
            with patch.object(m, 'native_drive', return_value=self.remote(['editorial-method.md']), create=True):
                result = m.execute_once(root / 'state', 'slot', {}, lambda: ready, upload)
                second = m.execute_once(root / 'state', 'slot', {}, lambda: ready, upload)
            self.assertEqual(result['status'], 'DONE')
            self.assertEqual(second['status'], 'ALREADY_DONE')
            self.assertEqual(result['method_gaps'], uploads[0]['method_plan']['method_gaps'])
            self.assertEqual(json.loads((root / 'state/slot.json').read_text())['method_gaps'], result['method_gaps'])
            self.assertEqual(len(uploads), 1)
            self.assertEqual(Path(ready['manifest']).read_bytes(), original)

    def test_feed_status_retains_prepare_stop_then_records_upload_intent_and_outcome(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root/'state'
            identity = {'date':'2026-11-18', 'slot':'wed', 'episode':'ep73'}
            stopped = m.execute_once(state, 'first', identity, lambda: {'status':'STOPPED',
                'reason':'SOURCE_REQUIRED_MISSING: ep73/cowork/brief.research.json',
                'gaps':['ep73/cowork/brief.research.json']}, self.fail)
            self.assertEqual(stopped['status'], 'STOPPED')
            ready = self.method_fixture(root, [])
            ready['episode'] = 'ep73'
            def upload(packet):
                manifest = json.loads(Path(packet['manifest']).read_text())
                row = next(row for row in manifest['files'] if row['file_name']=='feed-status.json')
                self.assertEqual(row['operation'], 'update_or_create_unique')
                self.assertFalse(row['publish_last'])
                value = json.loads(Path(row['local_path']).read_text())
                self.assertTrue(value['attempts'][-1]['unknown_write'])
                self.assertEqual(value['attempts'][-1]['phase'], 'upload')
                return {'status':'DONE','episode':'ep73'}
            result = m.execute_once(state, 'second', identity, lambda: ready, upload)
            self.assertEqual(result['status'], 'DONE')
            ledger = json.loads((state/'inbox/feed-status.json').read_text())
            self.assertTrue(any(a['result']=='STOPPED' and 'SOURCE_REQUIRED_MISSING' in a['error'] for a in ledger['attempts']))
            self.assertEqual(ledger['attempts'][-1]['result'], 'DONE')
            before = (state/'first.json').read_bytes()
            m.execute_once(state, 'first', identity, self.fail, self.fail)
            self.assertEqual((state/'first.json').read_bytes(), before)

    def test_duplicate_new_rule_still_blocks_upload(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); ready = self.method_fixture(root, ['app-card-rules.md'])
            writes = []
            with patch.object(m, 'native_drive', return_value=self.remote(['app-card-rules.md'] * 2), create=True):
                result = m.execute_once(root / 'state', 'slot', {}, lambda: ready,
                    lambda r: writes.append(r) or {'status': 'DONE', 'episode': 'ep69'})
            self.assertEqual(result['status'], 'STOPPED')
            self.assertEqual(writes, [])

    def test_missing_new_method_receipt_completes_but_cannot_hide_gaps_or_change_existing_id(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            ready = self.method_fixture(root, ['editorial-method.md', 'app-card-rules.md'])
            packet = root / 'session-packet.json'
            packet_raw = b'{"episode":"ep69","air_date":"2026-11-04","slot":"wed","data_as_of":"2026-11-04","phase":"writing"}\n'
            packet.write_bytes(packet_raw)
            original = json.loads(Path(ready['manifest']).read_bytes())
            packet_row = {'source': 'registry + verified source period', 'local_path': str(packet),
                'folder_id': '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ', 'bytes': packet.stat().st_size,
                'sha256': hashlib.sha256(packet.read_bytes()).hexdigest(), 'publish_last': True,
                'file_id': '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt'}
            packet_row.update(file_name='session-packet.json', mime_type='application/json')
            original['files'][0].update(file_name='START-HERE.md', mime_type='text/markdown')
            original['files'].append(packet_row)
            Path(ready['manifest']).write_text(json.dumps(original))
            ready['manifest_sha256'] = hashlib.sha256(Path(ready['manifest']).read_bytes()).hexdigest()
            with patch.object(m, 'native_drive', return_value=self.remote(['editorial-method.md'])):
                ready = m.preflight_upload(ready)
            final = json.loads(Path(ready['manifest']).read_bytes())
            note = root / 'START-HERE-final.md'
            note.write_bytes(Path(final['files'][0]['local_path']).read_bytes() + '週評缺件：fixture\n'.encode())
            final['files'][0].update(local_path=str(note), bytes=note.stat().st_size,
                                     sha256=hashlib.sha256(note.read_bytes()).hexdigest())
            final_path = root / 'final-upload-manifest.json'; final_path.write_text(json.dumps(final))
            method = final['method_candidates'][0]
            delivered = {'status': 'DONE', 'episode': 'ep69', 'source_manifest_sha256': ready['manifest_sha256'],
                'final_manifest_path': str(final_path), 'final_manifest_sha256': hashlib.sha256(final_path.read_bytes()).hexdigest(),
                'packet_id': packet_row['file_id'], 'packet_raw_sha256': packet_row['sha256'], 'external_mutations': 1,
                'method_gaps': ready['method_plan']['method_gaps'],
                'verified_files': [dict(local_path=r['local_path'], bytes=r['bytes'], sha256=r['sha256'],
                    readback_sha256=r['sha256'], drive_id=r.get('file_id', 'inbox-' + str(i))) for i, r in enumerate(final['files'])],
                'verified_methods': [dict(file_name=method['file_name'], file_id='id-0', drive_id='id-0',
                    before_sha256=method['sha256'], bytes=method['bytes'], sha256=method['sha256'], readback_sha256=method['sha256'])]}
            helper_spec = importlib.util.spec_from_file_location('drive_route_fixture',
                Path(__file__).with_name('drive-agent-route.test.py'))
            helper = importlib.util.module_from_spec(helper_spec); helper_spec.loader.exec_module(helper)
            rows = final['files'][:-1] + [method] + final['files'][-1:]
            ids = {r['local_path']: r['drive_id'] for r in delivered['verified_files']}
            ids[method['local_path']] = 'id-0'
            trace = helper.upload_events(ready, rows, ids)
            delivered['event_log_path'] = str(root / 'drive-events.json')
            helper.change_trace(delivered, trace)
            self.assertEqual(m.verify_upload_receipt(ready, delivered)['status'], 'DONE')
            for ident in ('unplanned-method-id', 'gap-app-card-id'):
                altered = json.loads(json.dumps(trace))
                altered['events'].insert(0, {'tool': 'google_drive.update_file',
                    'arguments': {'fileId': ident}, 'result': {'isError': False, 'structuredContent': {}}})
                helper.change_trace(delivered, altered)
                with self.assertRaisesRegex(ValueError, 'EVENT_MUTATION_OUTSIDE_SCOPE_OR_REPEATED'):
                    m.verify_upload_receipt(ready, delivered)
            helper.change_trace(delivered, trace)
            with self.assertRaisesRegex(ValueError, 'METHOD_GAPS_RECEIPT_MISMATCH'):
                m.verify_upload_receipt(ready, {**delivered, 'method_gaps': []})
            with self.assertRaisesRegex(ValueError, 'METHOD_READBACK_INCOMPLETE'):
                m.verify_upload_receipt(ready, {**delivered, 'verified_methods': []})
            preserved_note = note.read_bytes()
            note.write_text('週評缺件：fixture\n')
            final['files'][0].update(bytes=note.stat().st_size, sha256=hashlib.sha256(note.read_bytes()).hexdigest())
            final_path.write_text(json.dumps(final))
            hidden = json.loads(json.dumps(delivered))
            hidden['final_manifest_sha256'] = hashlib.sha256(final_path.read_bytes()).hexdigest()
            hidden['verified_files'][0].update(bytes=note.stat().st_size, sha256=final['files'][0]['sha256'],
                                               readback_sha256=final['files'][0]['sha256'])
            with self.assertRaisesRegex(ValueError, 'METHOD_GAPS_ROUTING_NOTE_MISSING'):
                m.verify_upload_receipt(ready, hidden)
            note.write_bytes(preserved_note)
            final['files'][0].update(bytes=note.stat().st_size, sha256=hashlib.sha256(note.read_bytes()).hexdigest())
            final_path.write_text(json.dumps(final))
            delivered['verified_methods'][0]['file_id'] = 'wrong-id'
            with self.assertRaisesRegex(ValueError, 'METHOD_READBACK_INCOMPLETE'):
                m.verify_upload_receipt(ready, delivered)
            self.assertEqual(packet.read_bytes(), packet_raw)

    def test_method_preflight_reuses_same_raw_and_updates_same_id_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
            candidates, files = [], []
            for index, name in enumerate(('app-card-rules.md', 'app-writing-rules.md', 'delivery-contract.md')):
                path = root / name
                path.write_text('versioned rule ' + str(index))
                digest = hashlib.sha256(path.read_bytes()).hexdigest()
                candidates.append({'folder_id': folder, 'file_name': name, 'local_path': str(path),
                                   'bytes': path.stat().st_size, 'sha256': digest, 'mime_type': 'text/markdown'})
                files.append({'id': 'existing-' + str(index), 'name': name, 'parents': [folder],
                              'mime_type': 'text/markdown', 'raw_sha256': digest if index == 0 else 'a' * 64})
            manifest = {'method_candidates': candidates}
            inventory = {'folder_id': folder, 'complete': True, 'files': files}
            plan = m.plan_method_updates(manifest, inventory)
            self.assertEqual([r['operation'] for r in plan['methods']], ['reuse', 'update', 'update'])
            self.assertEqual([r['file_id'] for r in plan['methods']], [r['id'] for r in files])
            self.assertEqual(plan['external_mutations'], 0)
            for bad in [dict(inventory, complete=False),
                        dict(inventory, files=files + [files[0]])]:
                with self.assertRaises(ValueError):
                    m.plan_method_updates(manifest, bad)

    def test_missing_required_remote_method_cli_stops_without_create(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); ready = self.method_fixture(root, ['editorial-method.md'])
            output = io.StringIO()
            with patch.object(m, 'native_drive', return_value=self.remote([])), contextlib.redirect_stdout(output):
                code = m.main(['--method-update-manifest', ready['manifest']])
            self.assertEqual(code, 3)
            receipt = json.loads(output.getvalue())
            self.assertEqual(receipt['status'], 'STOPPED')
            self.assertEqual(receipt['external_mutations'], 0)
            self.assertIn('METHOD_EXISTING_UNIQUE_REQUIRED', receipt['reason'])
    def test_upload_event_listing_uses_shared_completeness_rules(self):
        spec = importlib.util.spec_from_file_location('route_replay', Path(__file__).with_name('drive-agent-route.test.py'))
        replay = importlib.util.module_from_spec(spec); spec.loader.exec_module(replay)
        with tempfile.TemporaryDirectory() as tmp:
            ready, receipt, trace = replay.external_replay(Path(tmp))
            for event in trace['events']:
                if event['tool'] == 'google_drive.list_folder':
                    event['result']['structuredContent'].pop('complete', None)
            replay.change_trace(receipt, trace)
            self.assertEqual(m.verify_upload_receipt(ready, receipt)['status'], 'DONE')
            event = next(e for e in trace['events'] if e['tool'] == 'google_drive.list_folder')
            page = event['result']['structuredContent']
            for flag in m.drive_listing.FLAGS:
                with self.subTest(flag=flag):
                    page[flag] = True
                    replay.change_trace(receipt, trace)
                    with self.assertRaisesRegex(ValueError, 'EVENT_LIST_INCOMPLETE'):
                        m.verify_upload_receipt(ready, receipt)
                    del page[flag]
            for complete in (None, False, 1, 'true'):
                page['complete'] = complete
                replay.change_trace(receipt, trace)
                with self.subTest(complete=complete), self.assertRaisesRegex(ValueError, 'EVENT_LIST_INCOMPLETE'):
                    m.verify_upload_receipt(ready, receipt)
            page['complete'] = True
            replay.change_trace(receipt, trace)
            self.assertEqual(m.verify_upload_receipt(ready, receipt)['status'], 'DONE')
            page['files'].append(None)
            replay.change_trace(receipt, trace)
            with self.assertRaisesRegex(ValueError, 'EVENT_LIST_INCOMPLETE'):
                m.verify_upload_receipt(ready, receipt)

    def test_upload_event_verifier_rejects_duplicate_listing_ids(self):
        spec = importlib.util.spec_from_file_location('route_replay', Path(__file__).with_name('drive-agent-route.test.py'))
        replay = importlib.util.module_from_spec(spec); spec.loader.exec_module(replay)
        with tempfile.TemporaryDirectory() as tmp:
            ready, receipt, trace = replay.external_replay(Path(tmp))
            self.assertEqual(m.verify_upload_receipt(ready, receipt)['status'], 'DONE')
            event = next(e for e in trace['events'] if e['tool'] == 'google_drive.list_folder')
            rows = event['result']['structuredContent']['files']
            rows.extend([{'id': 'duplicate-unused-id', 'title': 'unused-a'},
                         {'id': 'duplicate-unused-id', 'title': 'unused-b'}])
            replay.change_trace(receipt, trace)
            with self.assertRaisesRegex(ValueError, 'EVENT_LIST_INCOMPLETE'):
                m.verify_upload_receipt(ready, receipt)

    def test_upload_event_listing_boundaries_and_top_k_pin(self):
        spec = importlib.util.spec_from_file_location('route_replay', Path(__file__).with_name('drive-agent-route.test.py'))
        replay = importlib.util.module_from_spec(spec); spec.loader.exec_module(replay)
        with tempfile.TemporaryDirectory() as tmp:
            ready, receipt, trace = replay.external_replay(Path(tmp))
            event = next(e for e in trace['events'] if e['tool'] == 'google_drive.list_folder')
            original = list(event['result']['structuredContent']['files'])
            for top_k, count, accepted in ((100, 99, True), (100, 100, False), (1000, 100, False), (1000, 99, False)):
                event['arguments']['top_k'] = top_k
                event['result']['structuredContent'] = {'files': original + [
                    {'id': 'irrelevant-'+str(i), 'title': 'other-'+str(i)} for i in range(count-len(original))]}
                replay.change_trace(receipt, trace)
                with self.subTest(top_k=top_k, count=count):
                    if accepted: self.assertEqual(m.verify_upload_receipt(ready, receipt)['status'], 'DONE')
                    else:
                        with self.assertRaisesRegex(ValueError, 'EVENT_LIST_INCOMPLETE'):
                            m.verify_upload_receipt(ready, receipt)

    def test_upload_event_expansion_accepts_155_and_rejects_incomplete_or_drifting_scan(self):
        import copy
        spec=importlib.util.spec_from_file_location('route_replay',Path(__file__).with_name('drive-agent-route.test.py'))
        replay=importlib.util.module_from_spec(spec);spec.loader.exec_module(replay)
        with tempfile.TemporaryDirectory() as tmp:
            ready,receipt,trace=replay.external_replay(Path(tmp))
            index=next(i for i,e in enumerate(trace['events']) if e['tool']=='google_drive.list_folder')
            first=trace['events'][index]
            original=first['result']['structuredContent']['files']
            expanded=original+[{'id':'filler-'+str(i),'title':'irrelevant-'+str(i)} for i in range(155-len(original))]
            first['result']['structuredContent']={'files':expanded[:100]}
            second=copy.deepcopy(first);second['arguments']['top_k']=200
            second['result']['structuredContent']={'files':expanded}
            trace['events'].insert(index+1,second)
            replay.change_trace(receipt,trace)
            self.assertEqual(m.verify_upload_receipt(ready,receipt)['status'],'DONE')
            second['result']['structuredContent']['truncated']=True
            replay.change_trace(receipt,trace)
            with self.assertRaisesRegex(ValueError,'EVENT_LIST_INCOMPLETE'):m.verify_upload_receipt(ready,receipt)
            second['result']['structuredContent']={'files':expanded[1:]}
            replay.change_trace(receipt,trace)
            with self.assertRaisesRegex(ValueError,'EVENT_LIST_INCOMPLETE'):m.verify_upload_receipt(ready,receipt)

    def test_jp60_relist_at_200_after_proven_191_matches_real_fri2_order(self):
        # 2026-11-20 fri-2 (EVENT_LIST_INCOMPLETE): the inbox held 191 files; the model listed
        # 100 (full) -> 200 (191, complete), then relisted directly at 200 after every upload
        # (192..198). A folder already proven complete in this run may restart at the smallest
        # scan limit above that proven count; everything else stays strict.
        import copy
        spec=importlib.util.spec_from_file_location('route_replay',Path(__file__).with_name('drive-agent-route.test.py'))
        replay=importlib.util.module_from_spec(spec);spec.loader.exec_module(replay)
        with tempfile.TemporaryDirectory() as tmp:
            ready,receipt,trace=replay.external_replay(Path(tmp))
            base=copy.deepcopy(trace['events'])
            index=next(i for i,e in enumerate(base) if e['tool']=='google_drive.list_folder')
            first=base[index]
            self.assertTrue(first['arguments']['url'].endswith(m.INBOX_FOLDER))
            original=first['result']['structuredContent']['files']
            grown=original+[{'id':'filler-%03d'%i,'title':'irrelevant-%03d'%i} for i in range(205-len(original))]
            def scan(top_k,files):
                event=copy.deepcopy(first);event['arguments']['top_k']=top_k
                event['result']['structuredContent']={'files':files};return event
            def verify(head,tail=()):
                events=copy.deepcopy(base);events[index:index+1]=list(head)
                at=next(i for i,e in enumerate(events) if e['tool']=='google_drive.get_file_metadata' and e['arguments']['fileId']==replay.PACKET)
                events[at:at]=list(tail);trace['events']=events
                replay.change_trace(receipt,trace)
                return m.verify_upload_receipt(ready,receipt)
            proven=[scan(100,grown[:100]),scan(200,grown[:191])]
            real=[scan(200,grown[:n]) for n in range(192,199)]
            self.assertEqual(verify(proven+real[:3],real[3:])['status'],'DONE')
            # A full relist still has to widen to the next limit before it counts.
            self.assertEqual(verify(proven,[scan(200,grown[:200]),scan(400,grown[:201])])['status'],'DONE')
            negatives={
                'first listing of the folder at 200':([scan(200,grown[:191])],()),
                'relist dropped an id from the proven listing':(proven,[scan(200,grown[1:193])]),
                'relist returned fewer rows than proven':(proven,[scan(200,grown[:150])]),
                'relist jumped past 200 to 400':(proven,[scan(400,grown[:192])]),
                'relist full at 200 then no widening':(proven,[scan(200,grown[:200])]),
                'relist above top_k':(proven,[scan(200,grown[:201])]),
                'relist flagged truncated':(proven,[dict(scan(200,grown[:192]),result={'structuredContent':{'files':grown[:192],'truncated':True}})]),
            }
            for name,(head,tail) in negatives.items():
                with self.subTest(name),self.assertRaisesRegex(ValueError,'EVENT_LIST_INCOMPLETE'):
                    verify(head,tail)

    def test_144_new_original_uploads_and_all_raw_readbacks_gate_packet_after_expansion(self):
        import copy,base64
        spec=importlib.util.spec_from_file_location('route_replay',Path(__file__).with_name('drive-agent-route.test.py'))
        replay=importlib.util.module_from_spec(spec);spec.loader.exec_module(replay)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);ready,receipt,trace=replay.external_replay(root)
            source=Path(ready['manifest']);original=json.loads(source.read_bytes())
            final_path=Path(receipt['final_manifest_path']);final=json.loads(final_path.read_bytes())
            extra=[];witnesses=[];uploads=[];readbacks=[]
            for i in range(144):
                local=source.parent/('synthetic-original-%03d.json'%i);raw=json.dumps({'synthetic_offline_original':i}).encode();local.write_bytes(raw)
                ident='extra-'+str(i)
                row={'source':'ep69/'+local.name,'local_path':str(local),'file_name':local.name,'folder_id':m.INBOX_FOLDER,
                     'mime_type':'application/json','bytes':len(raw),'sha256':m.hashlib.sha256(raw).hexdigest(),'publish_last':False}
                extra.append(row);witnesses.append({'local_path':str(local),'drive_id':ident,'bytes':len(raw),'sha256':row['sha256'],'readback_sha256':row['sha256']})
                uploads.append({'tool':'google_drive.upload_file','arguments':{'file_uri':str(local),'file_name':local.name,
                                'parent_folder_id':m.INBOX_FOLDER,'mime_type':row['mime_type']},'result':{'isError':False,'structuredContent':{'id':ident}}})
                readbacks.extend([{'tool':'google_drive.get_file_metadata','arguments':{'fileId':ident},'result':{'isError':False,'structuredContent':{
                        'id':ident,'title':local.name,'parent_ids':[m.INBOX_FOLDER],'mime_type':row['mime_type'],'size':str(len(raw))}}},
                    {'tool':'google_drive.fetch','arguments':{'url':'https://drive.google.com/file/d/'+ident+'/view','download_raw_file':True,'include_base64':True},
                     'result':{'isError':False,'structuredContent':{'b64_string':base64.b64encode(raw).decode(),'file_size_bytes':len(raw)}}}])
            for value,p in [(original,source),(final,final_path)]:
                value['files'][-1:-1]=extra;p.write_text(json.dumps(value))
            ready['manifest_sha256']=m.hashlib.sha256(source.read_bytes()).hexdigest()
            receipt.update(source_manifest_sha256=ready['manifest_sha256'],final_manifest_sha256=m.hashlib.sha256(final_path.read_bytes()).hexdigest(),external_mutations=145)
            receipt['verified_files'][-1:-1]=witnesses
            trace['source_manifest_sha256']=ready['manifest_sha256']
            initial=next(e for e in trace['events'] if e['tool']=='google_drive.list_folder')
            all_rows=initial['result']['structuredContent']['files']+[{'id':w['drive_id'],'name':r['file_name']} for r,w in zip(extra,witnesses)]
            full=copy.deepcopy(initial);full['result']['structuredContent']={'files':all_rows[:100]}
            expanded=copy.deepcopy(initial);expanded['arguments']['top_k']=200;expanded['result']['structuredContent']={'files':all_rows}
            at=next(i for i,e in enumerate(trace['events']) if e['tool']=='google_drive.get_file_metadata' and e['arguments']['fileId']==replay.PACKET)
            trace['events'][at:at]=uploads+[full,expanded]+readbacks
            replay.change_trace(receipt,trace)
            self.assertGreater(len(receipt['verified_files']),144)
            self.assertEqual(m.verify_upload_receipt(ready,receipt)['status'],'DONE')
            last=readbacks[-1];trace['events'].remove(last);replay.change_trace(receipt,trace)
            with self.assertRaisesRegex(ValueError,'PACKET_PUBLISHED_BEFORE_RAW_READBACK'):m.verify_upload_receipt(ready,receipt)

    def test_extra_listing_args_rejected_and_trailing_unneeded_partial_scan_cannot_be_ignored(self):
        import copy
        spec=importlib.util.spec_from_file_location('route_replay',Path(__file__).with_name('drive-agent-route.test.py'))
        replay=importlib.util.module_from_spec(spec);spec.loader.exec_module(replay)
        with tempfile.TemporaryDirectory() as tmp:
            ready,receipt,trace=replay.external_replay(Path(tmp))
            first=next(e for e in trace['events'] if e['tool']=='google_drive.list_folder')
            first['arguments']['page_token']='invented'
            replay.change_trace(receipt,trace)
            with self.assertRaisesRegex(ValueError,'EVENT_LIST_INCOMPLETE'):m.verify_upload_receipt(ready,receipt)
            del first['arguments']['page_token']
            # No method rows depend on this allowed folder, so the final pending-scan guard is essential.
            ids={r['file_id'] for r in receipt['verified_methods']}
            source=Path(ready['manifest']);final_path=Path(receipt['final_manifest_path'])
            for p in [source,final_path]:
                value=json.loads(p.read_bytes());value['method_candidates']=[];p.write_text(json.dumps(value))
            ready['manifest_sha256']=m.hashlib.sha256(source.read_bytes()).hexdigest()
            ready['method_plan']={'methods':[],'method_gaps':[]}
            receipt.update(source_manifest_sha256=ready['manifest_sha256'],final_manifest_sha256=m.hashlib.sha256(final_path.read_bytes()).hexdigest(),verified_methods=[])
            trace['source_manifest_sha256']=ready['manifest_sha256']
            trace['events']=[e for e in trace['events'] if e['arguments'].get('fileId') not in ids
                and not any('/'+ident+'/view' in e['arguments'].get('url','') for ident in ids)]
            replay.change_trace(receipt,trace);self.assertEqual(m.verify_upload_receipt(ready,receipt)['status'],'DONE')
            trace['events'].append({'tool':'google_drive.list_folder','arguments':{'url':'https://drive.google.com/drive/folders/'+m.METHOD_FOLDER,'top_k':100},
                'result':{'isError':False,'structuredContent':{'files':[{'id':'unused-'+str(i)} for i in range(100)]}}})
            replay.change_trace(receipt,trace)
            # #208 R1: anything after the packet's final readback is also refused on its own.
            with self.assertRaisesRegex(ValueError,'EVENT_LIST_INCOMPLETE|PACKET_FINAL_READBACK_NOT_LAST'):m.verify_upload_receipt(ready,receipt)

    def test_replay_rejects_changed_bytes_before_upload_and_does_not_reset_intent(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            packet = root / 'session-packet.json'
            packet.write_text(json.dumps({'episode': 'ep68', 'air_date': '2026-10-30',
                'slot': 'fri', 'data_as_of': '2026-10-30', 'phase': 'writing'}))
            raw = packet.read_bytes()
            manifest = root / 'upload-manifest.json'
            manifest.write_text(json.dumps({'episode': 'ep68', 'ready': True, 'dryrun': False,
                'status': 'READY', 'files': [{'local_path': str(packet), 'sha256': hashlib.sha256(raw).hexdigest(),
                'bytes': len(raw), 'folder_id': '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ',
                'file_id': '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt', 'publish_last': True}],
                'method_candidates': []}))
            digest = hashlib.sha256(manifest.read_bytes()).hexdigest()
            ready = m.replay_ready(manifest, digest)
            calls = []
            upload = lambda ready: calls.append(ready['manifest_sha256']) or {'status': 'DONE', 'episode': 'ep68'}
            now = datetime.datetime(2026, 11, 1, 10, 0, tzinfo=m.TAIPEI)
            self.assertEqual(m.execute_replay(now, root / 'state', ready, upload)['status'], 'DONE')
            self.assertEqual(m.execute_replay(now, root / 'state', ready, upload)['status'], 'ALREADY_DONE')
            self.assertEqual(calls, [digest])
            packet.write_text('changed')
            with self.assertRaisesRegex(ValueError, 'REPLAY_LOCAL_BYTES_DRIFT'):
                m.replay_ready(manifest, digest)
            with self.assertRaisesRegex(ValueError, 'REPLAY_MANIFEST_PIN_MISMATCH'):
                m.replay_ready(manifest, '0' * 64)

    def test_replay_unknown_result_is_not_retried_and_other_episode_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            now = datetime.datetime(2026, 11, 1, 10, 0, tzinfo=m.TAIPEI)
            ready = {**self.method_fixture(Path(tmp), []), 'episode': 'ep68'}
            calls = []
            def unknown(ready):
                calls.append(1)
                raise TimeoutError('unknown external result')
            self.assertEqual(m.execute_replay(now, Path(tmp), ready, unknown)['status'], 'STOPPED')
            self.assertEqual(m.execute_replay(now, Path(tmp), ready, unknown)['status'], 'ALREADY_STOPPED')
            self.assertEqual(calls, [1])
            with self.assertRaisesRegex(ValueError, 'REPLAY_EP68_READY_REQUIRED'):
                m.execute_replay(now, Path(tmp), {**ready, 'episode': 'ep69'}, unknown)

    def test_wednesday_friday_slot_is_once_and_missed_day_is_not_replayed(self):
        self.assertEqual(m.slot_for(datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI)), ('2026-11-04', 'wed'))
        self.assertIsNone(m.slot_for(datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI), {'2026-11-04:wed'}))
        self.assertIsNone(m.slot_for(datetime.datetime(2026, 11, 5, 15, 35, tzinfo=m.TAIPEI)))
        self.assertEqual(m.slot_for(datetime.datetime(2026, 11, 6, 15, 35, tzinfo=m.TAIPEI)), ('2026-11-06', 'fri'))
        self.assertEqual(m.slot_for(datetime.datetime(2026, 11, 6, 18, 39, tzinfo=m.TAIPEI)), ('2026-11-06', 'fri'))
        self.assertEqual(m.slot_for(datetime.datetime(2026, 11, 6, 18, 40, tzinfo=m.TAIPEI)), ('2026-11-06', 'fri'))
        self.assertEqual(m.slot_for(datetime.datetime(2026, 11, 6, 10, 40, tzinfo=datetime.timezone.utc)), ('2026-11-06', 'fri'))

    def test_confirmed_market_closure_is_a_durable_noop_without_preparation(self):
        with tempfile.TemporaryDirectory() as tmp:
            now = datetime.datetime(2026, 10, 23, 15, 35, tzinfo=m.TAIPEI)
            def forbidden(*_):
                self.fail('closure must not collect or upload')
            result = m.execute_slot(now, Path(tmp), forbidden, forbidden)
            self.assertEqual(result['status'], 'MARKET_CLOSED')
            self.assertEqual(result['date_label'], '2026-10-23(Fri)')
            receipt = json.loads((Path(tmp) / 'noops/2026-10-23.json').read_text())
            self.assertEqual(receipt['status'], 'MARKET_CLOSED')

    def test_taipei_clock_controls_date_and_pre_slot_never_starts(self):
        self.assertIsNone(m.slot_for(datetime.datetime(2026, 11, 4, 15, 34, tzinfo=m.TAIPEI)))
        self.assertEqual(m.slot_for(datetime.datetime(2026, 11, 4, 7, 35, tzinfo=datetime.timezone.utc)), ('2026-11-04', 'wed'))
        self.assertIsNone(m.slot_for(datetime.datetime(2026, 11, 4, 23, 59, tzinfo=datetime.timezone.utc)))

    def test_verify_only_selects_ep69_by_registry_date_without_creating_runtime_state(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            registry = root / 'episode-registry.json'
            registry.write_text(json.dumps({'active_episode': 'ep69', 'episodes': {
                'ep69': {'air_date': '2026-11-04', 'slot_type': 'wed', 'status': 'in_production'}}}))
            command = [sys.executable, str(Path(m.__file__)), '--verify-only', '--air-date', '2026-11-04',
                       '--registry', str(registry), '--expected-episode', 'ep69', '--source-root', str(root),
                       '--state-root', str(root / 'state'), '--run-root', str(root / 'runs')]
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            receipt = json.loads(result.stdout)
            self.assertEqual(receipt['selected_episode'], 'ep69')
            self.assertEqual(receipt['date_label'], '2026-11-04(Wed)')
            self.assertIn('ep69/cowork/brief.research.json', receipt['missing_inputs'])
            self.assertEqual(receipt['external_mutations'], 0)
            self.assertFalse((root / 'state').exists())
            self.assertFalse((root / 'runs').exists())
            self.assertEqual(sorted(p.name for p in root.iterdir()), ['episode-registry.json'])

    def test_verify_only_friday_is_feed_slot_and_non_slot_day_stays_skipped(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            registry = root / 'episode-registry.json'
            registry.write_text(json.dumps({'active_episode': 'ep70', 'episodes': {
                'ep70': {'air_date': '2026-11-06', 'slot_type': 'fri', 'status': 'in_production'}}}))
            for day, label, slot, slot_result in [
                ('2026-11-06', '2026-11-06(Fri)', 'fri', {'status': 'FEED_SLOT'}),
                ('2026-11-05', '2026-11-05(Thu)', None, {'status': 'NO_SLOT', 'reason': 'NON_FEED_DAY', 'date': '2026-11-05', 'date_label': '2026-11-05(Thu)', 'external_mutations': 0})]:
                with self.subTest(day=label):
                    run = subprocess.run([sys.executable, str(Path(m.__file__)), '--verify-only', '--air-date', day,
                        '--registry', str(registry), '--source-root', str(root), '--state-root', str(root / 'state'),
                        '--run-root', str(root / 'runs')], capture_output=True, text=True)
                    self.assertEqual(run.returncode, 0, run.stderr)
                    receipt = json.loads(run.stdout)
                    self.assertEqual(receipt['slot_result'], slot_result)
                    self.assertEqual(receipt['slot'], slot)
                    self.assertEqual(receipt['date_label'], label)
                    self.assertEqual(receipt['external_mutations'], 0)
                    self.assertEqual(receipt['models'], 0)
                    if slot == 'fri':
                        self.assertEqual(receipt['selected_episode'], 'ep70')
                        self.assertEqual(receipt['blockers'], [])
                    self.assertEqual(sorted(p.name for p in root.iterdir()), ['episode-registry.json'])

    def test_one_successful_slot_does_not_reprepare_or_reupload_on_second_tick(self):
        with tempfile.TemporaryDirectory() as tmp:
            calls = []
            prepare = lambda date, slot: calls.append(('prepare', date, slot)) or self.method_fixture(Path(tmp), [])
            upload = lambda ready: calls.append(('upload', ready['episode'])) or {'status': 'DONE', 'episode': ready['episode'], 'packet_id': 'fixed'}
            now = datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI)
            self.assertEqual(m.execute_slot(now, Path(tmp), prepare, upload)['status'], 'DONE')
            self.assertEqual(m.execute_slot(now, Path(tmp), prepare, upload)['status'], 'ALREADY_DONE')
            self.assertEqual(calls, [('prepare', '2026-11-04', 'wed'), ('upload', 'ep69')])

    def test_zero_research_or_unknown_upload_stops_without_repeating(self):
        with tempfile.TemporaryDirectory() as tmp:
            calls = []
            now = datetime.datetime(2026, 11, 6, 15, 35, tzinfo=m.TAIPEI)
            prepare = lambda *_, **kwargs: calls.append('prepare') or {'status': 'STOPPED', 'reason': 'no research originals'}
            upload = lambda *_: calls.append('upload')
            self.assertEqual(m.execute_slot(now, Path(tmp), prepare, upload)['status'], 'STOPPED')
            self.assertEqual(m.execute_slot(now, Path(tmp), prepare, upload)['status'], 'ALREADY_STOPPED')
            self.assertEqual(calls, ['prepare'])

    def test_capacity_fallback_stays_on_same_packet_and_stops_after_two_models(self):
        calls = []
        def attempt(model, packet):
            calls.append((model, packet))
            if model == 'gpt-6.1-sol': return {'status': 'CAPACITY', 'pre_execution': True, 'external_mutations': 0}
            return {'status': 'DONE', 'episode': 'ep69', 'packet_id': 'fixed'}
        ready = {'episode': 'ep69', 'manifest': '/fixture/manifest.json'}
        result = m.attempt_models(ready, attempt)
        self.assertEqual(result['status'], 'DONE')
        self.assertEqual(calls, [('gpt-6.1-sol', ready), ('gpt-6-sol', ready)])
        calls.clear()
        self.assertEqual(m.attempt_models(ready, lambda model, packet: calls.append(model) or {'status': 'CAPACITY', 'pre_execution': True, 'external_mutations': 0})['status'], 'STOPPED')
        self.assertEqual(calls, ['gpt-6.1-sol', 'gpt-6-sol', 'gpt-5.6-sol'])

    def test_uploader_destination_policy_rejects_test_inbox_before_model(self):
        manifest = {'files': [{'folder_id': '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ'}],
                    'method_candidates': [{'folder_id': '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'}]}
        m.validate_destinations(manifest)
        for bad in ('1VU0wOKFfaPaPNpw1IZ3250recfAehnoV', '14CwPIq1n58fOtDxBNmY9DWzhEWkAlOPz',
                    '1lxGit_nmxJlCJLGUStGBbEFN8jRNrMDF', 'unknown'):
            with self.subTest(folder=bad):
                manifest['files'][0]['folder_id'] = bad
                with self.assertRaisesRegex(ValueError, 'DRIVE_FOLDER_OUTSIDE_SCOPE'):
                    m.validate_destinations(manifest)
        manifest['files'][0]['folder_id'] = '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ'
        manifest['method_candidates'][0]['folder_id'] = '1VU0wOKFfaPaPNpw1IZ3250recfAehnoV'
        with self.assertRaisesRegex(ValueError, 'DRIVE_FOLDER_OUTSIDE_SCOPE'):
            m.validate_destinations(manifest)

    def test_development_units_schedule_and_bound_the_existing_feed_cli(self):
        units = Path(m.__file__).resolve().parents[2] / 'deploy/systemd-user'
        service, timer = configparser.ConfigParser(interpolation=None, strict=False), configparser.ConfigParser(strict=False)
        service.read(units / 'jcv-podcast-drive-feed.service')
        timer.read(units / 'jcv-podcast-drive-feed.timer')
        calendars = [line.split('=', 1)[1] for line in (units / 'jcv-podcast-drive-feed.timer').read_text().splitlines() if line.startswith('OnCalendar=')]
        self.assertEqual(sorted(calendars), ['Fri *-*-* 15:35:00 Asia/Taipei', 'Fri *-*-* 18:40:00 Asia/Taipei', 'Wed *-*-* 15:35:00 Asia/Taipei'])
        self.assertEqual(timer['Timer']['Persistent'], 'false')
        self.assertEqual(timer['Timer']['Unit'], 'jcv-podcast-drive-feed.service')
        command = service['Service']['ExecStart']
        self.assertIn('/usr/bin/env -i', command)
        self.assertIn('/podcast/tools/drive-cycle.py', command)
        self.assertIn('--state-root %h/.local/state/jcv-podcast/drive-feed/state', command)
        self.assertIn('--run-root %h/.local/state/jcv-podcast/drive-feed/runs', command)
        self.assertEqual(service['Service']['TimeoutStartSec'], '22500s')
        self.assertEqual(service['Service']['MemoryMax'], '4G')
        self.assertEqual(service['Service']['CPUQuota'], '100%')
        self.assertEqual(service['Service']['TasksMax'], '256')

    def test_unknown_write_response_never_triggers_fallback(self):
        calls = []
        result = m.attempt_models({'episode': 'ep69'}, lambda model, packet: calls.append(model) or {'status': 'CAPACITY', 'pre_execution': False, 'external_mutations': None})
        self.assertEqual(result['status'], 'STOPPED')
        self.assertEqual(calls, ['gpt-6.1-sol'])

    def test_only_structured_pre_execution_capacity_error_allows_model_switch(self):
        raw = ('{"type":"thread.started","thread_id":"t"}\n'
               '{"type":"turn.started"}\n'
               '{"type":"turn.failed","error":{"message":"model is at capacity"}}\n')
        self.assertTrue(m.pre_execution_capacity(raw))
        self.assertFalse(m.pre_execution_capacity(raw.replace('turn.failed', 'item.completed')))
        self.assertFalse(m.pre_execution_capacity('{"type":"item.started","item":{"type":"command_execution"}}\n' + raw))
        self.assertFalse(m.pre_execution_capacity('Error: model is at capacity'))
        # #208 R1: a turn that starts after the capacity failure is not proof of zero writes.
        self.assertFalse(m.pre_execution_capacity(raw + '{"type":"turn.started"}\n'))
        self.assertFalse(m.pre_execution_capacity(raw + '{"type":"turn.started"}\n' + raw.splitlines()[-1] + '\n'))
        self.assertFalse(m.pre_execution_capacity('{"type":"turn.started"}\n' + raw))
        self.assertFalse(m.pre_execution_capacity(raw + '{"type":"error","message":"model is at capacity"}\n'))

    def test_structured_capacity_diagnostic_allows_the_same_packet_fallback(self):
        events = ('{"type":"thread.started","thread_id":"t"}\n'
                  '{"type":"turn.started"}\n'
                  '{"type":"error","message":"Selected model is at capacity"}\n'
                  '{"type":"turn.failed","error":{"message":"Selected model is at capacity"}}\n')
        self.assertTrue(m.pre_execution_capacity(events))
        self.assertFalse(m.pre_execution_capacity(events.replace('"type":"error"', '"type":"item.started"')))
        self.assertFalse(m.pre_execution_capacity(events.replace('"message":"Selected model is at capacity"}', '"message":"connection unknown"}', 1)))

    def test_non_feed_day_emits_noop_receipt_without_calling_preparation(self):
        with tempfile.TemporaryDirectory() as tmp:
            def forbidden(*_): self.fail('non-feed day cannot collect or upload')
            result = m.execute_slot(datetime.datetime(2026, 11, 5, 15, 35, tzinfo=m.TAIPEI), tmp, forbidden, forbidden)
            self.assertEqual(result['status'], 'NO_SLOT')
            self.assertEqual(json.loads(Path(result['receipt']).read_text())['date_label'], '2026-11-05(Thu)')
            self.assertFalse(list(Path(tmp).glob('*.lock')))

    def test_done_requires_final_note_and_each_raw_drive_readback(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            def write(name, raw):
                p = root / name; p.write_bytes(raw); return str(p)
            def digest(raw): return hashlib.sha256(raw).hexdigest()
            packet = b'{"episode":"ep69"}\n'
            note = '當週最新週評檔名：week.md\n一句主命題：待驗觀點\n'.encode()
            note_path, packet_path = write('START-HERE-final.md', note), write('session-packet.json', packet)
            folder = '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ'
            rows = [
                {'local_path': note_path, 'folder_id': folder, 'file_name': 'START-HERE-EP69.md', 'source': 'generated routing note', 'bytes': len(note), 'sha256': digest(note), 'publish_last': False},
                {'local_path': packet_path, 'folder_id': folder, 'file_name': 'session-packet.json', 'source': 'registry + verified source period', 'bytes': len(packet), 'sha256': digest(packet), 'publish_last': True, 'file_id': '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt'},
            ]
            original = {'episode': 'ep69', 'files': [dict(rows[0], local_path='old-note.md'), rows[1]], 'method_candidates': []}
            source_raw = json.dumps(original).encode()
            source_path = write('upload-manifest.json', source_raw)
            final_raw = json.dumps({'episode': 'ep69', 'files': rows, 'method_candidates': []}).encode()
            final_path = write('final-upload-manifest.json', final_raw)
            delivered = {'status': 'DONE', 'episode': 'ep69', 'source_manifest_sha256': digest(source_raw),
                         'final_manifest_path': final_path, 'final_manifest_sha256': digest(final_raw),
                         'packet_id': '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt', 'packet_raw_sha256': digest(packet),
                         'verified_files': [dict(local_path=row['local_path'], bytes=row['bytes'], sha256=row['sha256'],
                                                 readback_sha256=row['sha256'], drive_id=str(i)) for i, row in enumerate(rows)],
                         'verified_methods': [], 'external_mutations': 1}
            ready = {'episode': 'ep69', 'manifest': source_path, 'manifest_sha256': digest(source_raw)}
            with self.assertRaisesRegex(ValueError, 'UPLOAD_EVENT_LOG_MISSING_OR_OUTSIDE_ATTEMPT'):
                m.verify_upload_receipt(ready, delivered)
            delivered['verified_files'][0]['readback_sha256'] = '0' * 64
            with self.assertRaisesRegex(ValueError, 'DRIVE_READBACK_INCOMPLETE'):
                m.verify_upload_receipt(ready, delivered)


class PrepareResumeTest(unittest.TestCase):
    now = datetime.datetime(2026, 11, 11, 18, 20, tzinfo=m.TAIPEI)
    key = '2026-11-11-wed'

    def fixture(self, root):
        def write(path, value):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(value) if not isinstance(value, str) else value)
            return {'path': str(path.resolve()), 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
        state = root / 'state'; old_run = root / 'runs' / self.key / 'original'
        old_run.mkdir(parents=True)
        log = write(old_run / '01-snapshot-plan.json',
            'Traceback (most recent call last):\nValueError: SOURCE_REQUIRED_MISSING: ep71/cowork/brief.research.json\n')
        witness = write(old_run / '01-snapshot-error.json', {'stage': 'plan', 'closedObserved': True,
            'exitCode': 1, 'isolated_output': log['path']})
        stopped = {'status': 'STOPPED', 'date': '2026-11-11', 'slot': 'wed', 'stage': 'prepare',
            'reason': 'READINESS_ERROR_STOP_SEE_LOG', 'preparation': {'status': 'STOPPED',
            'reason': 'READINESS_ERROR_STOP_SEE_LOG', 'pointer': {'status': 'STOPPED',
            'reason': 'READINESS_ERROR_STOP_SEE_LOG', 'episode': None, 'run': str(old_run.resolve()),
            'air_date': '2026-11-11', 'slot': 'wed', 'feed_number': 1, 'models': 0, 'external_mutations': 0}}}
        original = write(state / (self.key + '.json'), stopped)
        registry = {'active_episode': 'ep71', 'episodes': {'ep71': {'episode': 71, 'air_date': '2026-11-11',
            'slot_type': 'wed', 'status': 'in_production'}}}
        news = b'formal research original (fixture)\n'
        brief = {'episode': 'ep71', 'air_date': '2026-11-11', 'slot_type': 'wed', 'phase': 'research',
            'data_as_of': '2026-11-11', 'required_inputs': [{'role': 'news', 'path': 'ep71/news.md',
                'bytes': len(news), 'sha256': hashlib.sha256(news).hexdigest()}]}
        originals = {'episode-registry.json': json.dumps(registry).encode(), 'ep71/news.md': news,
            'ep71/cowork/brief.research.json': json.dumps(brief).encode()}
        snapshot = {'episode': 'ep71', 'active_episode': 'ep71', 'registry_entry': registry['episodes']['ep71'],
            'at_utc': '2026-11-11T10:17:00Z', 'identity': {'instance/name': 'jcv-dev',
            'project/project-id': 'jcv-dev-joyce-20260605'}, 'files': [{'path': name, 'bytes': len(raw),
            'sha256': hashlib.sha256(raw).hexdigest(), 'base64': m.base64.b64encode(raw).decode()}
            for name, raw in originals.items()]}
        snap = write(root / 'source-snapshot.json', snapshot)
        brief_sha = hashlib.sha256(originals['ep71/cowork/brief.research.json']).hexdigest()
        checker = write(root / 'checker.json', {'schema': 'drive-prepare-check/v1', 'episode': 'ep71',
            'air_date': '2026-11-11', 'brief_sha256': brief_sha, 'snapshot_sha256': snap['sha256'],
            'checked_at': '2026-11-11T10:18:00Z', 'exit_code': 0,
            'stdout': 'COWORK_BRIEF_PASS ep71 phase=research inputs=1 path=ep71/cowork/brief.research.json\n'})
        authority = write(root / 'source-order.md', 'fixture source owner authority; no live authorization')
        budget = write(root / 'accounting.json', {'schema': 'drive-prepare-accounting/v1',
            'source_id': 'original-source-order', 'owner': 'P3 feed/controller owner', 'key': self.key,
            'original_state_sha256': original['sha256'], 'authority': authority,
            'limits': {'service_starts': 2, 'prepare_resumes': 1, 'models': 3, 'external_mutations': 100},
            'used': {'service_starts': 2, 'prepare_resumes': 0, 'models': 0, 'external_mutations': 0},
            'reserve': {'service_starts': 0, 'prepare_resumes': 1, 'models': 3, 'external_mutations': 100}})
        request = {'schema': 'drive-prepare-resume/v1', 'key': self.key, 'episode': 'ep71',
            'original_state_sha256': original['sha256'], 'reason': 'Original brief supplied and checked',
            'runtime_sha256': hashlib.sha256(Path(m.__file__).read_bytes()).hexdigest(),
            'stop_witness': witness, 'stop_log': log, 'snapshot': snap, 'brief_sha256': brief_sha,
            'checker': checker, 'accounting': budget}
        write(root / 'request.json', request)
        return state, stopped, request

    def resume(self, root, request, upload):
        path = root / 'request.json'; path.write_text(json.dumps(request))
        names = ['editorial-method.md', 'voice-profile-奎叔.md', 'voice-lexicon-奎叔.md',
            'audience-and-tone.md', 'pre-write-transcript-review.md', 'app-card-rules.md',
            'app-writing-rules.md', 'delivery-contract.md']
        with patch.object(m, 'native_drive', return_value=CycleTest().remote(names)):
            return m.resume_prepare(self.now, root / 'state', root / 'runs', self.key, path,
                hashlib.sha256(path.read_bytes()).hexdigest(), upload)

    def test_repaired_brief_reaches_existing_builder_and_same_intent_upload_once(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state, stopped, request = self.fixture(root)
            before = (state / (self.key + '.json')).read_bytes()
            calls = []
            def upload(ready):
                calls.append(ready)
                packet = json.loads(Path(json.loads(Path(ready['manifest']).read_bytes())['files'][-1]['local_path']).read_bytes())
                self.assertEqual((packet['episode'], packet['air_date']), ('ep71', '2026-11-11'))
                return {'status': 'DONE', 'episode': 'ep71', 'external_mutations': 2,
                    'model_attempts': [{'model': 'gpt-6.1-sol', 'status': 'DONE'}]}
            result = self.resume(root, request, upload)
            self.assertEqual(result['status'], 'DONE', result)
            self.assertEqual(len(calls), 1)
            self.assertEqual(Path(result['resume']['original_state']).read_bytes(), before)
            self.assertEqual(result['resume']['accounting']['used']['service_starts'], 2)
            self.assertEqual(result['resume']['charged']['prepare_resumes'], 1)
            self.assertEqual(result['resume']['charged']['models'], 3)
            self.assertTrue(result['resume']['started_at'])
            self.assertTrue(result['resume']['ended_at'])
            self.assertEqual(self.resume(root, request, upload)['status'], 'ALREADY_DONE')
            self.assertEqual(m.execute_slot(self.now, state, self.fail, self.fail)['status'], 'ALREADY_DONE')
            self.assertEqual(len(calls), 1)


    def update_binding(self, request, name, change):
        path = Path(request[name]['path'])
        value = json.loads(path.read_bytes())
        change(value)
        path.write_text(json.dumps(value))
        request[name]['sha256'] = hashlib.sha256(path.read_bytes()).hexdigest()

    def test_refusals_preserve_original_bytes_and_never_call_upload(self):
        cases = ['request_pin', 'state_pin', 'runtime_pin', 'different_episode', 'different_day',
            'before_slot', 'source_pin', 'missing_brief', 'checker_failure', 'checker_brief_pin',
            'checker_future', 'unknown_models', 'exhausted_models', 'exhausted_other_counter',
            'missing_source_authority', 'wrong_stage', 'unknown_upload', 'unknown_prior_usage',
            'wrong_stop_error', 'unclosed_stop', 'wrong_stop_run', 'already_resumed', 'source_wrong_date',
            'request_invalid_shape', 'accounting_invalid_shape']
        for case in cases:
            with self.subTest(case=case), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); state, stopped, request = self.fixture(root)
                now = self.now
                if case == 'state_pin': request['original_state_sha256'] = '0' * 64
                if case == 'runtime_pin': request['runtime_sha256'] = '0' * 64
                if case == 'different_episode': request['episode'] = 'ep72'
                if case == 'different_day': now += datetime.timedelta(days=1)
                if case == 'before_slot': now = now.replace(hour=15, minute=34)
                if case == 'source_pin': request['snapshot']['sha256'] = '0' * 64
                if case == 'missing_brief':
                    self.update_binding(request, 'snapshot', lambda s: s.update(files=[r for r in s['files'] if not r['path'].endswith('brief.research.json')]))
                if case == 'source_wrong_date':
                    self.update_binding(request, 'snapshot', lambda s: s['registry_entry'].update(air_date='2026-11-13'))
                if case.startswith('checker_'):
                    def change(c):
                        if case == 'checker_failure': c['exit_code'] = 1
                        if case == 'checker_brief_pin': c['brief_sha256'] = '0' * 64
                        if case == 'checker_future': c['checked_at'] = '2026-11-12T10:18:00Z'
                    self.update_binding(request, 'checker', change)
                if case in ('unknown_models', 'exhausted_models', 'exhausted_other_counter', 'missing_source_authority'):
                    def budget(a):
                        if case == 'unknown_models': a['used']['models'] = 'unknown'
                        if case == 'exhausted_models': a['limits']['models'] = 0
                        if case == 'exhausted_other_counter':
                            a['used']['source_commands'] = 8; a['limits']['source_commands'] = 8; a['reserve']['source_commands'] = 1
                        if case == 'missing_source_authority': a['authority']['path'] += '.missing'
                    self.update_binding(request, 'accounting', budget)
                if case in ('wrong_stage', 'unknown_upload', 'unknown_prior_usage', 'already_resumed'):
                    if case == 'wrong_stage': stopped['stage'] = 'method_preflight'
                    if case == 'unknown_upload': stopped.update(status='UPLOAD_INTENT_UNKNOWN', stage='upload', upload={})
                    if case == 'unknown_prior_usage': stopped['preparation']['pointer']['models'] = None
                    if case == 'already_resumed': stopped['resume'] = {'started_at': 'earlier'}
                    (state / (self.key + '.json')).write_text(json.dumps(stopped))
                    request['original_state_sha256'] = hashlib.sha256((state / (self.key + '.json')).read_bytes()).hexdigest()
                if case == 'wrong_stop_error':
                    path = Path(request['stop_log']['path']); path.write_text('ValueError: another failure')
                    request['stop_log']['sha256'] = hashlib.sha256(path.read_bytes()).hexdigest()
                if case == 'unclosed_stop': self.update_binding(request, 'stop_witness', lambda w: w.update(closedObserved=False))
                if case == 'wrong_stop_run': self.update_binding(request, 'stop_witness', lambda w: w.update(isolated_output='/another/run'))
                if case == 'accounting_invalid_shape':
                    self.update_binding(request, 'accounting', lambda a: a.update(used=[]))
                if case == 'request_invalid_shape': request = []
                path = root / 'request.json'; path.write_text(json.dumps(request))
                digest = '0' * 64 if case == 'request_pin' else hashlib.sha256(path.read_bytes()).hexdigest()
                before = (state / (self.key + '.json')).read_bytes()
                with patch.object(m, 'native_drive', side_effect=AssertionError('must not contact Drive')):
                    result = m.resume_prepare(now, state, root / 'runs', self.key, path, digest, self.fail)
                self.assertEqual(result['mode'], 'PREPARE_RESUME_REJECTED', result)
                self.assertEqual((state / (self.key + '.json')).read_bytes(), before)
                self.assertEqual(json.loads(Path(result['audit']).read_bytes())['new_models'], 0)
                self.assertFalse((root / 'runs' / self.key / 'prepare-resume-1').exists())

    def test_unresolved_required_source_fails_actual_producer_and_consumes_claim(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state, _, request = self.fixture(root)
            self.update_binding(request, 'snapshot', lambda s: s.update(files=[r for r in s['files'] if r['path'] != 'ep71/news.md']))
            self.update_binding(request, 'checker', lambda c: c.update(snapshot_sha256=request['snapshot']['sha256']))
            result = self.resume(root, request, self.fail)
            self.assertEqual(result['status'], 'STOPPED')
            self.assertEqual(result['stage'], 'prepare')
            self.assertTrue(result['resume']['ended_at'])
            self.assertEqual(result['resume']['charged']['models'], 3)
            before = (state / (self.key + '.json')).read_bytes()
            self.assertEqual(self.resume(root, request, self.fail)['mode'], 'PREPARE_RESUME_REJECTED')
            self.assertEqual((state / (self.key + '.json')).read_bytes(), before)
            self.assertEqual(m.execute_slot(self.now, state, self.fail, self.fail)['status'], 'ALREADY_STOPPED')

    def test_insufficient_mutation_reservation_cannot_reach_uploader(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); _, _, request = self.fixture(root)
            self.update_binding(request, 'accounting', lambda a: a['reserve'].update(external_mutations=0))
            result = self.resume(root, request, self.fail)
            self.assertEqual(result['status'], 'STOPPED')
            self.assertIn('RESUME_MUTATION_BUDGET_EXHAUSTED', result['reason'])
            self.assertEqual(result['resume']['charged']['service_starts'], 2)

    def test_crash_after_persistent_intent_cannot_be_retried(self):
        for seam in ('prepare', 'upload'):
            with self.subTest(seam=seam), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); state, _, request = self.fixture(root)
                def crash(*args, **kwargs): raise SystemExit('simulated process exit')
                real_run = m.subprocess.run
                def runner(command, **kwargs):
                    if any(str(part).endswith('/prepare-drive-session.mjs') for part in command): crash()
                    return real_run(command, **kwargs)
                with self.assertRaises(SystemExit):
                    if seam == 'prepare':
                        with patch.object(m.subprocess, 'run', side_effect=runner): self.resume(root, request, self.fail)
                    else: self.resume(root, request, crash)
                before = (state / (self.key + '.json')).read_bytes()
                saved = json.loads(before)
                self.assertEqual(saved['status'], 'PREPARE_RESUME_INTENT_UNKNOWN' if seam == 'prepare' else 'UPLOAD_INTENT_UNKNOWN')
                self.assertIsNone(saved['resume']['ended_at'])
                self.assertEqual(self.resume(root, request, self.fail)['mode'], 'PREPARE_RESUME_REJECTED')
                self.assertEqual((state / (self.key + '.json')).read_bytes(), before)

    def test_real_process_locks_exclude_same_key_and_other_writer(self):
        for name in (self.key + '.lock', 'drive-writer.lock'):
            with self.subTest(lock=name), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); state, _, request = self.fixture(root)
                command = [sys.executable, '-c',
                    'import fcntl,sys; f=open(sys.argv[1],"a+b"); fcntl.flock(f,fcntl.LOCK_EX); print("locked",flush=True); sys.stdin.read()', str(state / name)]
                child = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
                try:
                    self.assertEqual(child.stdout.readline().strip(), 'locked')
                    before = (state / (self.key + '.json')).read_bytes()
                    self.assertEqual(self.resume(root, request, self.fail)['status'], 'BUSY')
                    self.assertEqual(m.execute_slot(self.now, state, self.fail, self.fail)['status'], 'BUSY')
                    self.assertEqual((state / (self.key + '.json')).read_bytes(), before)
                finally:
                    child.communicate('', timeout=10)

    def test_claim_reserves_all_source_counters_without_resetting_history(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); _, _, request = self.fixture(root)
            def budget(a):
                a['used'].update(models=1, source_commands=9, prepare_resumes=2)
                a['limits'].update(models=2, source_commands=12, prepare_resumes=3)
                a['reserve'].update(models=1, source_commands=2)
            self.update_binding(request, 'accounting', budget)
            observed = []
            def upload(ready):
                observed.append(ready['resume_max_model_attempts'])
                return {'status': 'STOPPED', 'reason': 'fixture capacity', 'model_attempts': [{}], 'external_mutations': 0}
            result = self.resume(root, request, upload)
            self.assertEqual(observed, [1])
            self.assertEqual(result['resume']['charged'], {'service_starts': 2, 'prepare_resumes': 3,
                'models': 2, 'external_mutations': 100, 'source_commands': 11})
            self.assertEqual(result['resume']['observed_model_attempts'], 1)
            self.assertEqual(result['resume']['observed_external_mutations'], 0)

    def test_budget_caps_capacity_model_fallback(self):
        calls = []
        result = m.attempt_models({'episode': 'ep71'}, lambda model, ready: calls.append(model) or
            {'status': 'CAPACITY', 'pre_execution': True, 'external_mutations': 0}, max_attempts=1)
        self.assertEqual(result['status'], 'STOPPED')
        self.assertEqual(calls, ['gpt-6.1-sol'])

    def test_readback_and_replay_modes_cannot_combine_with_prepare_resume(self):
        common = ['--state-root', '/fixture/state', '--run-root', '/fixture/runs',
            '--resume-prepare-key', self.key, '--resume-prepare-request', '/fixture/request.json',
            '--resume-prepare-request-sha256', '0' * 64]
        for extra in (['--verify-only'], ['--recover-key', self.key], ['--replay-manifest', '/fixture/m.json'],
                      ['--expected-episode', 'ep71'], ['--method-update-manifest', '/fixture/m.json']):
            with self.subTest(extra=extra), contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as error:
                m.main(common + extra)
            self.assertEqual(error.exception.code, 2)

    def test_friday_fallback_cannot_reset_a_consumed_resume(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / '2026-11-13-fri-1.json').write_text(json.dumps({'date': '2026-11-13', 'slot': 'fri',
                'feed_number': 1, 'status': 'STOPPED', 'stage': 'prepare', 'resume': {'charged': {'models': 3}}}))
            with self.assertRaisesRegex(ValueError, 'FIRST_FEED_RESUME_REQUIRES_READBACK'):
                m.first_feed(root, '2026-11-13')


    def test_unsafe_new_run_parent_is_rejected_before_claim(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state, _, request = self.fixture(root)
            runs = root / 'new-runs'; runs.mkdir()
            outside = root / 'outside'; outside.mkdir()
            (runs / self.key).symlink_to(outside, target_is_directory=True)
            path = root / 'request.json'
            result = m.resume_prepare(self.now, state, runs, self.key, path,
                hashlib.sha256(path.read_bytes()).hexdigest(), self.fail)
            self.assertEqual(result['reason'], 'RESUME_RUN_PATH_UNSAFE')
            self.assertFalse((state / (self.key + '.before-prepare-resume.json')).exists())
            self.assertEqual(list(outside.iterdir()), [])

    def test_cli_uses_existing_builder_and_honors_one_remaining_model_attempt(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); _, _, request = self.fixture(root)
            self.update_binding(request, 'accounting', lambda a: a['reserve'].update(models=1))
            path = root / 'request.json'; path.write_text(json.dumps(request))
            fixed_now = self.now
            class Clock(datetime.datetime):
                @classmethod
                def now(cls, tz=None): return fixed_now.astimezone(tz or m.TAIPEI)
            real_run, real_is_file = m.subprocess.run, Path.is_file
            calls = []
            def runner(command, **kwargs):
                calls.append(command)
                if command[0] == 'bash':
                    return subprocess.CompletedProcess(command, 1,
                        stdout='{"type":"turn.failed","error":{"message":"model at capacity"}}\n', stderr='')
                return real_run(command, **kwargs)
            def dependency(path):
                if str(path) in {'/home/chenkuichen/app/test/scripts/launch-codex.sh',
                        '/home/chenkuichen/app/test/scripts/lib/provider-identity-from-output.mjs'}: return True
                return real_is_file(path)
            names = ['editorial-method.md', 'voice-profile-奎叔.md', 'voice-lexicon-奎叔.md',
                'audience-and-tone.md', 'pre-write-transcript-review.md', 'app-card-rules.md',
                'app-writing-rules.md', 'delivery-contract.md']
            workspace = root / 'workspace'
            (workspace / 'scripts/lib').mkdir(parents=True)
            (workspace / 'scripts/launch-codex.sh').write_text('# fixture launcher\n')
            (workspace / 'scripts/lib/provider-identity-from-output.mjs').write_text('// fixture\n')
            output = io.StringIO()
            with patch.dict(os.environ, {'PODCAST_WORKSPACE_ROOT': str(workspace)}), \
                    patch.object(m, 'require_development_host') as host, patch.object(m.datetime, 'datetime', Clock), \
                    patch.object(m.subprocess, 'run', side_effect=runner), patch.object(Path, 'is_file', dependency), \
                    patch.object(m, 'native_drive', return_value=CycleTest().remote(names)), contextlib.redirect_stdout(output):
                code = m.main(['--state-root', str(root / 'state'), '--run-root', str(root / 'runs'),
                    '--resume-prepare-key', self.key, '--resume-prepare-request', str(path),
                    '--resume-prepare-request-sha256', hashlib.sha256(path.read_bytes()).hexdigest()])
            self.assertEqual(code, 3)
            host.assert_called_once()
            result = json.loads(output.getvalue())
            self.assertEqual(result['resume']['observed_model_attempts'], 1)
            self.assertEqual(sum(c[0] == 'bash' for c in calls), 1)
            self.assertTrue(any(any(str(p).endswith('/prepare-drive-session.mjs') for p in c) for c in calls))
            self.assertFalse(any(any('wait-drive-session.py' in str(p) or 'read-drive-formal-inputs.mjs' in str(p) for p in c) for c in calls))


    def test_friday_second_or_legacy_intent_prevents_reviving_first_slot(self):
        for sibling in ('2026-11-13-fri-2.json', '2026-11-13-fri.json'):
            with self.subTest(sibling=sibling), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); state = root / 'state'; state.mkdir()
                key = '2026-11-13-fri-1'
                stopped = b'{"status":"STOPPED","stage":"prepare"}'
                (state / (key + '.json')).write_bytes(stopped)
                (state / sibling).write_text('{"status":"UPLOAD_INTENT_UNKNOWN"}')
                result = m.resume_prepare(self.now, state, root / 'runs', key,
                    root / 'not-read.json', '0' * 64, self.fail)
                self.assertEqual(result['reason'], 'RESUME_FRIDAY_SIBLING_INTENT_REQUIRES_READBACK')
                self.assertEqual((state / (key + '.json')).read_bytes(), stopped)

    def test_observed_over_budget_result_is_retained_and_never_marked_done(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); _, _, request = self.fixture(root)
            result = self.resume(root, request, lambda _: {'status': 'DONE', 'episode': 'ep71',
                'external_mutations': 101, 'model_attempts': [{}, {}, {}, {}]})
            self.assertEqual(result['status'], 'STOPPED')
            self.assertEqual(result['upload']['reason'], 'RESUME_OBSERVED_BUDGET_EXCEEDED')
            self.assertEqual(result['resume']['charged']['external_mutations'], 101)
            self.assertEqual(result['resume']['charged']['models'], 4)


    def friday_fixture(self, root):
        state, stopped, request = self.fixture(root)
        key = '2026-11-13-fri-1'
        stopped.update(date='2026-11-13', slot='fri', feed_number=1)
        stopped['preparation']['pointer'].update(air_date='2026-11-13', slot='fri')
        state_file = state / (key + '.json'); state_file.write_text(json.dumps(stopped))
        request.update(key=key, original_state_sha256=hashlib.sha256(state_file.read_bytes()).hexdigest())
        snapshot = json.loads(Path(request['snapshot']['path']).read_bytes())
        raw_files = {r['path']: m.base64.b64decode(r['base64']) for r in snapshot['files']}
        registry = json.loads(raw_files['episode-registry.json'])
        registry['episodes']['ep71'].update(air_date='2026-11-13', slot_type='fri')
        registry['episodes']['ep69'] = {'episode': 69, 'air_date': '2026-11-06', 'slot_type': 'fri', 'status': 'published'}
        raw_files['episode-registry.json'] = json.dumps(registry).encode()
        brief = json.loads(raw_files['ep71/cowork/brief.research.json'])
        brief.update(air_date='2026-11-13', slot_type='fri', data_as_of='2026-11-13')
        raw_files['ep71/cowork/brief.research.json'] = json.dumps(brief).encode()
        for name in ('event-forward-register.json', 'published-calls.json', 'frozen-calls.json', 'forecast-contracts.json'):
            raw_files['ep69/' + name] = b'{"episode":"ep69"}'
        snapshot.update(registry_entry=registry['episodes']['ep71'], at_utc='2026-11-13T10:17:00Z',
            files=[{'path': name, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(),
                'base64': m.base64.b64encode(raw).decode()} for name, raw in raw_files.items()])
        path = Path(request['snapshot']['path']); path.write_text(json.dumps(snapshot))
        request['snapshot']['sha256'] = hashlib.sha256(path.read_bytes()).hexdigest()
        request['brief_sha256'] = hashlib.sha256(raw_files['ep71/cowork/brief.research.json']).hexdigest()
        self.update_binding(request, 'checker', lambda c: c.update(air_date='2026-11-13',
            checked_at='2026-11-13T10:18:00Z', brief_sha256=request['brief_sha256'], snapshot_sha256=request['snapshot']['sha256']))
        def budget(a):
            a.update(key=key, original_state_sha256=request['original_state_sha256'])
            a['limits']['models'] = 1; a['reserve']['models'] = 1
        self.update_binding(request, 'accounting', budget)
        path = root / 'request.json'; path.write_text(json.dumps(request))
        return state, key, request, path

    def test_crash_after_sidecars_before_state_blocks_friday_fallback_and_retains_charge(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state, key, request, path = self.friday_fixture(root)
            state_file = state / (key + '.json'); before = state_file.read_bytes()
            real_save = m.save_intent
            def crash_before_state(target, value):
                if target == state_file and value['status'] == 'PREPARE_RESUME_INTENT_UNKNOWN':
                    raise SystemExit('crash after durable claim before initial state')
                return real_save(target, value)
            with patch.object(m, 'save_intent', side_effect=crash_before_state), self.assertRaises(SystemExit):
                m.resume_prepare(datetime.datetime(2026, 11, 13, 18, 20, tzinfo=m.TAIPEI), state,
                    root / 'runs', key, path, hashlib.sha256(path.read_bytes()).hexdigest(), self.fail)
            self.assertEqual(state_file.read_bytes(), before)
            calls = []
            result = m.execute_slot(datetime.datetime(2026, 11, 13, 18, 45, tzinfo=m.TAIPEI), state,
                lambda *a, **kw: calls.append('prepare') or {'status': 'STOPPED'},
                lambda *a: calls.append('upload'))
            self.assertEqual(calls, [], result)
            self.assertIn('FIRST_FEED_RESUME_REQUIRES_READBACK', result['reason'])
            claim = json.loads((state / (key + '.prepare-resume-claim.json')).read_bytes())
            self.assertEqual(claim['accounting']['reserve']['models'], 1)
            self.assertEqual(claim['charged']['models'], 1)

    def test_orphan_or_legacy_resume_sidecars_block_friday_fallback_even_without_state(self):
        for suffix in ('.prepare-resume-claim.json', '.before-prepare-resume.json', '.prepare-resume-request.json'):
            for has_state in (False, True):
                with self.subTest(suffix=suffix, has_state=has_state), tempfile.TemporaryDirectory() as tmp:
                    root = Path(tmp); key = '2026-11-13-fri-1'
                    if has_state:
                        (root / (key + '.json')).write_text(json.dumps({'date': '2026-11-13', 'slot': 'fri',
                            'feed_number': 1, 'status': 'STOPPED', 'stage': 'prepare'}))
                    (root / (key + suffix)).write_text('{"charged":{"models":1}}')
                    calls = []
                    result = m.execute_slot(datetime.datetime(2026, 11, 13, 18, 45, tzinfo=m.TAIPEI), root,
                        lambda *a, **kw: calls.append('prepare') or {'status': 'STOPPED'},
                        lambda *a: calls.append('upload'))
                    self.assertEqual(calls, [], result)
                    self.assertIn('FIRST_FEED_RESUME_REQUIRES_READBACK', result['reason'])


    def test_atomic_claim_survives_crash_before_any_archive_or_state_update(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state, key, request, path = self.friday_fixture(root)
            original = (state / (key + '.json')).read_bytes()
            real_claim = m.create_prepare_claim
            def crash_after_claim(target, value):
                real_claim(target, value)
                raise SystemExit('crash immediately after durable atomic reservation')
            with patch.object(m, 'create_prepare_claim', side_effect=crash_after_claim), self.assertRaises(SystemExit):
                m.resume_prepare(datetime.datetime(2026, 11, 13, 18, 20, tzinfo=m.TAIPEI), state,
                    root / 'runs', key, path, hashlib.sha256(path.read_bytes()).hexdigest(), self.fail)
            self.assertEqual((state / (key + '.json')).read_bytes(), original)
            self.assertFalse((state / (key + '.before-prepare-resume.json')).exists())
            claim = state / (key + '.prepare-resume-claim.json')
            body = json.loads(claim.read_bytes())
            self.assertEqual(body['charged']['models'], 1)
            self.assertEqual(body['accounting']['used']['service_starts'], 2)
            self.assertEqual(body['admission']['original_state_sha256'], request['original_state_sha256'])
            with self.assertRaisesRegex(ValueError, 'FIRST_FEED_RESUME_REQUIRES_READBACK'):
                m.first_feed(state, '2026-11-13')
            before = claim.read_bytes()
            with self.assertRaises(FileExistsError): m.create_prepare_claim(claim, {'charged': {'models': 0}})
            self.assertEqual(claim.read_bytes(), before)
            again = m.resume_prepare(datetime.datetime(2026, 11, 13, 18, 20, tzinfo=m.TAIPEI), state,
                root / 'runs', key, path, hashlib.sha256(path.read_bytes()).hexdigest(), self.fail)
            self.assertEqual(again['reason'], 'RESUME_ALREADY_CLAIMED_REQUIRES_READBACK')

    def test_verified_done_with_resume_claim_still_allows_existing_friday_supplement(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); manifest = root / 'final-upload-manifest.json'
            manifest.write_text('{"feed_number":1}')
            ready = {'episode': 'ep71'}; delivered = {'final_manifest_path': str(manifest)}
            (root / '2026-11-13-fri-1.json').write_text(json.dumps({'date': '2026-11-13', 'slot': 'fri',
                'feed_number': 1, 'status': 'DONE', 'resume': {'charged': {'models': 1}},
                'preparation': ready, 'upload': delivered}))
            (root / '2026-11-13-fri-1.prepare-resume-claim.json').write_text('{"charged":{"models":1}}')
            with patch.object(m, 'verify_upload_receipt', return_value=delivered) as verifier:
                self.assertEqual(m.first_feed(root, '2026-11-13'), ('ep71', str(manifest)))
            verifier.assert_called_once_with(ready, delivered)



# --- #208: per-call mutation detail plus separate integer count (synthetic fake transport) ---
# Shapes follow the 12/4 EP78 receipt structure (detail list of {tool, arguments, status, result},
# separate integer external_mutation_count, packet update last). No 12/4 bytes, IDs or results are used.
def _route_helper():
    spec = importlib.util.spec_from_file_location('issue208_route_fixture', Path(__file__).with_name('drive-agent-route.test.py'))
    helper = importlib.util.module_from_spec(spec); spec.loader.exec_module(helper)
    return helper


def realistic_writes(helper, ready, receipt, reuse_inbox=1):
    """Rebuild an event log with folder create/reuse, appended uploads, same-ID updates, packet last."""
    import base64, copy
    final = json.loads(Path(receipt['final_manifest_path']).read_bytes())
    card_rows, _, _ = m.card_material_rows(final)
    folders = sorted(receipt.get('card_material_folders', []), key=lambda f: f['folder_path'].count('/'))
    folder_ids = {f['folder_path']: f['drive_id'] for f in folders}
    card_rows = [dict(r, folder_id=folder_ids[r['folder_path']]) for r in card_rows]
    ids = {w['local_path']: w['drive_id'] for w in receipt['verified_files'] + receipt.get('verified_card_materials', [])}
    ids.update({r['local_path']: w['drive_id'] for r, w in zip(
        [r for r in final['method_candidates'] if r['file_name'] in {x['file_name'] for x in ready['method_plan']['methods']}],
        receipt['verified_methods'])})
    inbox, packet = final['files'][:-1], final['files'][-1]
    status = [r for r in inbox if m.status_projection(r)]
    updated = status[0] if status else next(r for r in inbox if r['source'] == 'generated routing note')
    originals = [r for r in inbox if r is not updated]
    reused, uploads = originals[:reuse_inbox], originals[reuse_inbox:] + card_rows
    methods = [r for r in final['method_candidates'] if r['local_path'] in ids]
    drive = {m.INBOX_FOLDER: [], m.METHOD_FOLDER: []}
    def put(folder, ident, name): drive.setdefault(folder, []).append({'id': ident, 'name': name})
    for row in reused + [updated, packet]: put(row['folder_id'], ids[row['local_path']], row['file_name'])
    for row in methods: put(row['folder_id'], ids[row['local_path']], row['file_name'])
    root_folder, created = (folders[0], folders[1:]) if folders else (None, [])
    if root_folder: put(root_folder['parent_id'], root_folder['drive_id'], root_folder['name']); drive[root_folder['drive_id']] = []
    events = []
    def call(tool, arguments, content, write=False):
        result = {'content': [{'type': 'text', 'text': 'synthetic'}], 'isError': False, 'structuredContent': content} if write \
            else {'structuredContent': content}
        events.append({'tool': 'google_drive.' + tool, 'arguments': arguments, 'result': result})
    def listing(folder):
        call('list_folder', {'url': 'https://drive.google.com/drive/folders/' + folder, 'top_k': 100},
             {'files': copy.deepcopy(drive[folder])})
    def meta(row, size=None):
        ident = ids[row['local_path']]
        call('get_file_metadata', {'fileId': ident}, {'id': ident, 'title': row['file_name'], 'parent_ids': [row['folder_id']],
             'mime_type': row['mime_type'], 'size': str(row['bytes'] if size is None else size)})
    def fetch(row, raw=None):
        ident = ids[row['local_path']]; raw = Path(row['local_path']).read_bytes() if raw is None else raw
        call('fetch', {'url': 'https://drive.google.com/file/d/' + ident + '/view', 'download_raw_file': True, 'include_base64': True},
             {'id': ident, 'b64_string': base64.b64encode(raw).decode(), 'file_size_bytes': len(raw)})
    def update(row):
        ident = ids[row['local_path']]
        call('update_file', {'fileId': ident, 'file_uri': row['local_path'], 'mime_type': row['mime_type']},
             {'id': ident, 'title': row['file_name'], 'parent_ids': [row['folder_id']], 'mime_type': row['mime_type'],
              'size': str(row['bytes'])}, write=True)
    listing(m.INBOX_FOLDER); listing(m.METHOD_FOLDER)
    if root_folder:
        call('get_file_metadata', {'fileId': root_folder['drive_id']}, {'id': root_folder['drive_id'], 'title': root_folder['name'],
             'parent_ids': [root_folder['parent_id']], 'mime_type': m.FOLDER_MIME})
        listing(root_folder['drive_id'])
    for folder in created:
        call('create_folder', {'name': folder['name'], 'parent_folder': folder['parent_id']},
             {'id': folder['drive_id'], 'title': folder['name'], 'parent_id': folder['parent_id'], 'success': True}, write=True)
        put(folder['parent_id'], folder['drive_id'], folder['name']); drive[folder['drive_id']] = []
        listing(folder['parent_id'])
        call('get_file_metadata', {'fileId': folder['drive_id']}, {'id': folder['drive_id'], 'title': folder['name'],
             'parent_ids': [folder['parent_id']], 'mime_type': m.FOLDER_MIME})
        listing(folder['drive_id'])
    touched = []
    for row in uploads:
        ident = ids[row['local_path']]
        call('upload_file', {'file_name': row['file_name'], 'file_uri': row['local_path'], 'mime_type': row['mime_type'],
             'parent_folder_id': row['folder_id']}, {'id': ident, 'title': row['file_name'], 'parent_id': row['folder_id'],
             'mime_type': row['mime_type'], 'success': True}, write=True)
        put(row['folder_id'], ident, row['file_name'])
        if row['folder_id'] not in touched: touched.append(row['folder_id'])
    for folder in touched: listing(folder)
    for row in reused + methods + uploads:
        meta(row); fetch(row)
    stale = b'{"schema":"synthetic-before"}\n'
    meta(updated, len(stale)); fetch(updated, stale); update(updated); meta(updated); fetch(updated)
    before = (helper.FIXTURES / 'ep67-packet.raw.json').read_bytes()
    meta(packet, len(before)); fetch(packet, before); update(packet); meta(packet); fetch(packet)
    trace = {'schema': 'drive-upload-events/v1', 'episode': ready['episode'],
             'source_manifest_sha256': ready['manifest_sha256'], 'events': events}
    detail = [{'tool': e['tool'], 'arguments': e['arguments'], 'status': 'RETURNED', 'result': e['result']}
              for e in events if e['tool'] in m.MUTATION_TOOLS]
    out = {**receipt, 'external_mutations': detail, 'external_mutation_count': len(detail),
           'verification_limitations': ['synthetic fake transport; not 12/4 production data']}
    helper.change_trace(out, trace)
    return out, trace


def fake_uploader_writes_receipt(helper, brief_path):
    """Plays the launcher: reads the real rendered brief, writes events + receipt into the attempt."""
    import re
    brief = Path(brief_path).read_text()
    manifest, manifest_sha = re.search(r'source manifest：`([^`]+)`，SHA256 `([0-9a-f]{64})`', brief).groups()
    receipt_path = re.search(r'收據：`([^`]+)`', brief)[1]
    plan_path = re.search(r'預檢計畫：`([^`]+)`', brief)[1]
    episode = re.search(r'目標 episode：`([^`]+)`', brief)[1]
    ready = {'episode': episode, 'manifest': manifest, 'manifest_sha256': manifest_sha,
             'method_plan': json.loads(Path(plan_path).read_bytes()), 'method_plan_path': plan_path}
    ready, receipt, _ = helper.replay_prepared(ready, with_cards=True)
    receipt, _ = realistic_writes(helper, ready, receipt)
    Path(receipt_path).write_text(json.dumps(receipt, ensure_ascii=False))
    return receipt


class Issue208MutationReceipt(unittest.TestCase):
    """Base rejected list+separate count with EXTERNAL_MUTATION_COUNT_MISSING before verify_upload_events."""

    def setUp(self):
        self.helper = _route_helper()
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def build(self):
        ready, receipt, _ = self.helper.external_replay(self.root / 'replay', with_cards=True,
                                                        episode='ep70', date='2026-11-06', slot='fri')
        receipt, trace = realistic_writes(self.helper, ready, receipt)
        return ready, receipt, trace

    def write(self, receipt, trace):
        self.helper.change_trace(receipt, trace)
        return receipt

    def test_list_detail_with_separate_count_passes_real_verifier_and_normalizes_to_one_integer(self):
        ready, receipt, trace = self.build()
        kinds = [d['tool'].rsplit('.', 1)[1] for d in receipt['external_mutations']]
        self.assertEqual(kinds.count('create_folder'), 8)
        self.assertEqual(kinds.count('update_file'), 2)
        self.assertGreater(kinds.count('upload_file'), 40)
        self.assertEqual(receipt['external_mutations'][-1]['arguments']['fileId'], receipt['packet_id'])
        self.assertEqual(receipt['external_mutation_count'], len(receipt['external_mutations']))
        original = json.loads(json.dumps(receipt))
        done = m.verify_upload_receipt(ready, receipt, {'path': '/fixture/upload-receipt.json', 'sha256': 'a' * 64})
        self.assertEqual(receipt, original)  # the frozen receipt is not rewritten
        self.assertIs(type(done['external_mutations']), int)
        self.assertEqual(done['external_mutations'], len(original['external_mutations']))
        self.assertEqual(done['external_mutation_count'], done['external_mutations'])
        self.assertEqual(done['external_mutations_detail'], original['external_mutations'])
        self.assertEqual(done['original_receipt'], {'path': '/fixture/upload-receipt.json', 'sha256': 'a' * 64})
        # Without a controller source, a receipt-carried original_receipt is refused.
        with self.assertRaisesRegex(ValueError, 'ORIGINAL_RECEIPT_REQUIRES_CONTROLLER_SOURCE'):
            m.verify_upload_receipt(ready, done)
        legacy = {k: v for k, v in original.items() if k not in {'external_mutations', 'external_mutation_count'}}
        legacy['external_mutations'] = len(original['external_mutations'])
        self.assertEqual(m.verify_upload_receipt(ready, legacy), legacy)  # canonical integer form unchanged
        source = {'path': '/fixture/legacy.json', 'sha256': 'c' * 64}
        self.assertEqual(m.verify_upload_receipt(ready, {**legacy, 'original_receipt': {'path': 'forged', 'sha256': '0' * 64}},
                                                 source), {**legacy, 'original_receipt': source})

    def test_before_packet_78_shape_cannot_be_done(self):
        ready, receipt, trace = self.build()
        packet_at = max(i for i, e in enumerate(trace['events']) if e['tool'] == 'google_drive.update_file')
        short = {**receipt, 'external_mutations': receipt['external_mutations'][:-1],
                 'external_mutation_count': len(receipt['external_mutations']) - 1}
        with self.assertRaises(ValueError):
            m.verify_upload_receipt(ready, short)
        truncated = {**trace, 'events': trace['events'][:packet_at]}
        with self.assertRaises(ValueError):
            m.verify_upload_receipt(ready, self.write(dict(short), truncated))

    def test_detail_must_match_each_event_not_only_length(self):
        import copy
        ready, receipt, trace = self.build()
        detail = receipt['external_mutations']
        first_upload = next(i for i, d in enumerate(detail) if d['tool'].endswith('upload_file'))
        def tool(d): d[first_upload]['tool'] = 'google_drive.update_file'
        def ident(d): d[-1]['arguments']['fileId'] = 'other-id'
        def parent(d): d[first_upload]['arguments']['parent_folder_id'] = m.METHOD_FOLDER
        def order(d): d[first_upload], d[first_upload + 1] = d[first_upload + 1], d[first_upload]
        def duplicate(d): d[first_upload + 1] = copy.deepcopy(d[first_upload])
        def packet_not_last(d): d.insert(first_upload, d.pop())
        def result(d): d[first_upload]['result']['structuredContent']['id'] = 'swapped-id'
        def flag(d): d[first_upload]['result']['isError'] = 0
        for change in (tool, ident, parent, order, duplicate, packet_not_last, result, flag):
            with self.subTest(change=change.__name__):
                bad = copy.deepcopy(receipt); change(bad['external_mutations'])
                with self.assertRaisesRegex(ValueError, 'EXTERNAL_MUTATION_DETAIL_(EVENT_MISMATCH|UNVERIFIED)'):
                    m.verify_upload_receipt(ready, bad)

    def test_unknown_failed_or_extra_detail_stops(self):
        import copy
        ready, receipt, trace = self.build()
        for change, error in (
                (lambda r: r['external_mutations'][3].update(status='UNKNOWN'), 'DETAIL_UNVERIFIED'),
                (lambda r: r['external_mutations'][3].update(status='FAILED'), 'DETAIL_UNVERIFIED'),
                (lambda r: r['external_mutations'][3]['result'].update(isError=True), 'DETAIL_UNVERIFIED'),
                (lambda r: r['external_mutations'][3].update(tool='google_drive.delete_file'), 'DETAIL_UNVERIFIED'),
                (lambda r: r['external_mutations'][3].update(extra=1), 'DETAIL_UNVERIFIED'),
                (lambda r: r['external_mutations'].append(copy.deepcopy(r['external_mutations'][3])), 'DETAIL_COUNT_MISMATCH'),
                (lambda r: r.update(external_mutations_detail=[]), 'DETAIL_CONFLICT')):
            with self.subTest(error=error):
                bad = copy.deepcopy(receipt); change(bad)
                with self.assertRaisesRegex(ValueError, error):
                    m.verify_upload_receipt(ready, bad)
        # Same append with a matching count: the event-derived count still refuses it.
        bad = copy.deepcopy(receipt); bad['external_mutations'].append(copy.deepcopy(bad['external_mutations'][3]))
        bad['external_mutation_count'] += 1
        with self.assertRaisesRegex(ValueError, 'EVENT_READBACK_OR_MUTATION_COUNT_INCOMPLETE'):
            m.verify_upload_receipt(ready, bad)
        # An unknown reply in the raw events cannot be certified as RETURNED.
        at = next(i for i, e in enumerate(trace['events']) if e['tool'] == 'google_drive.update_file')
        lost = copy.deepcopy(trace); lost['events'][at] = {k: v for k, v in lost['events'][at].items() if k != 'result'}
        lost['events'][at]['error'] = 'LOST_RESPONSE_SYNTHETIC'
        with self.assertRaisesRegex(ValueError, 'EVENT_MUTATION_REPLY_UNVERIFIED'):
            m.verify_upload_receipt(ready, self.write(copy.deepcopy(receipt), lost))

    def test_count_types_and_contradictions_stop(self):
        import copy
        ready, receipt, _ = self.build()
        n = receipt['external_mutation_count']
        for value in (None, True, False, str(n), -1, float(n), [n]):
            with self.subTest(count=value):
                bad = copy.deepcopy(receipt); bad['external_mutation_count'] = value
                with self.assertRaisesRegex(ValueError, 'EXTERNAL_MUTATION_(COUNT_MISSING|DETAIL_COUNT_MISMATCH)'):
                    m.verify_upload_receipt(ready, bad)
        bad = copy.deepcopy(receipt); del bad['external_mutation_count']
        with self.assertRaisesRegex(ValueError, 'EXTERNAL_MUTATION_COUNT_MISSING'):
            m.verify_upload_receipt(ready, bad)
        for value in (n - 1, n + 1, 0):
            with self.subTest(count=value):
                bad = copy.deepcopy(receipt); bad['external_mutation_count'] = value
                with self.assertRaisesRegex(ValueError, 'DETAIL_COUNT_MISMATCH'):
                    m.verify_upload_receipt(ready, bad)
        legacy = {k: v for k, v in receipt.items() if k != 'external_mutation_count'}
        for value in (None, True, False, str(n), -1, float(n), {}):
            with self.subTest(legacy=value):
                with self.assertRaisesRegex(ValueError, 'EXTERNAL_MUTATION_COUNT_MISSING'):
                    m.verify_upload_receipt(ready, {**legacy, 'external_mutations': value})
        for value in (n - 1, True, str(n), None):
            with self.subTest(conflict=value):
                with self.assertRaisesRegex(ValueError, 'EXTERNAL_MUTATION_COUNT_CONFLICT'):
                    m.verify_upload_receipt(ready, {**legacy, 'external_mutations': n, 'external_mutation_count': value})
        with self.assertRaisesRegex(ValueError, 'EVENT_READBACK_OR_MUTATION_COUNT_INCOMPLETE'):
            m.verify_upload_receipt(ready, {**legacy, 'external_mutations': n - 1})
        # Integer beside a detail that disagrees with the events is not ignored.
        detail = copy.deepcopy(receipt['external_mutations']); detail[0]['arguments']['name'] = 'renamed'
        with self.assertRaisesRegex(ValueError, 'DETAIL_EVENT_MISMATCH'):
            m.verify_upload_receipt(ready, {**legacy, 'external_mutations': n, 'external_mutations_detail': detail})
        # A receipt-supplied original_receipt is replaced by the controller's own SHA binding.
        claimed = {**legacy, 'external_mutations': n, 'external_mutations_detail': receipt['external_mutations'],
                   'original_receipt': {'path': 'forged', 'sha256': 'f' * 64}}
        source = {'path': '/fixture/receipt.json', 'sha256': 'b' * 64}
        self.assertEqual(m.verify_upload_receipt(ready, claimed, source)['original_receipt'], source)

    def test_raw_event_log_readback_and_later_audit_stay_strict(self):
        import copy
        ready, receipt, trace = self.build()
        bad = copy.deepcopy(receipt); bad['event_log_sha256'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'UPLOAD_EVENT_LOG_SHA_MISMATCH'):
            m.verify_upload_receipt(ready, bad)
        bad = copy.deepcopy(receipt); del bad['event_log_path']
        with self.assertRaisesRegex(ValueError, 'UPLOAD_EVENT_LOG_MISSING_OR_OUTSIDE_ATTEMPT'):
            m.verify_upload_receipt(ready, bad)
        events = trace['events']
        upload_at = next(i for i, e in enumerate(events) if e['tool'] == 'google_drive.upload_file')
        ident = events[upload_at]['result']['structuredContent']['id']
        final_fetch = max(i for i, e in enumerate(events) if e['tool'] == 'google_drive.fetch' and '/' + ident + '/' in e['arguments']['url'])
        last_inbox = max(i for i, e in enumerate(events) if e['tool'] == 'google_drive.list_folder'
                         and e['arguments']['url'].endswith('/' + m.INBOX_FOLDER))
        def drop_write(t): del t['events'][upload_at]
        def drop_readback(t): del t['events'][final_fetch]
        def duplicate_name(t):
            files = t['events'][last_inbox]['result']['structuredContent']['files']
            files.append({'id': 'duplicate-synthetic', 'name': files[0]['name']})
        def wrong_parent(t): t['events'][upload_at]['arguments']['parent_folder_id'] = m.METHOD_FOLDER
        def packet_first(t):
            packet = max(i for i, e in enumerate(t['events']) if e['tool'] == 'google_drive.update_file')
            t['events'].insert(upload_at, t['events'].pop(packet))
        for change in (drop_write, drop_readback, duplicate_name, wrong_parent, packet_first):
            with self.subTest(change=change.__name__):
                bad_trace = copy.deepcopy(trace); change(bad_trace)
                with self.assertRaises(ValueError):
                    m.verify_upload_receipt(ready, self.write(copy.deepcopy(receipt), bad_trace))
        self.write(receipt, trace)
        m.verify_upload_receipt(ready, receipt)
        # Receipt and events agree, but a later local audit of the final bytes is red.
        final = json.loads(Path(receipt['final_manifest_path']).read_bytes())
        Path(final['files'][0]['local_path']).write_bytes(b'drifted after receipt\n')
        with self.assertRaisesRegex(ValueError, 'LOCAL_FINAL_BYTES_DRIFT|SOURCE_MANIFEST_CHANGED'):
            m.verify_upload_receipt(ready, receipt)

    def run_main(self, launcher_rc=0, verifier=None, launcher=None):
        """Real main -> execute_slot -> preflight -> feed status -> upload -> attempt -> verifier."""
        helper = self.helper
        helper.source_tree(self.root, 'ep70', '2026-11-06', 'fri')
        _, pointer, _ = helper.run_wait(self.root, 'ep70', '2026-11-06', 'fri')
        manifest = json.loads(Path(pointer['manifest']).read_bytes())
        method_ids = {row['file_name']: 'method-%d' % i for i, row in enumerate(manifest['method_candidates'])}
        fixed_now = datetime.datetime(2026, 11, 6, 15, 36, tzinfo=m.TAIPEI)
        class Clock(datetime.datetime):
            @classmethod
            def now(cls, tz=None): return fixed_now.astimezone(tz or m.TAIPEI)
        real_run = m.subprocess.run
        calls = []
        def runner(command, **kwargs):
            if command[0] == 'bash':
                calls.append('launcher')
                if launcher:
                    return launcher(command, kwargs)
                fake_uploader_writes_receipt(helper, kwargs['env']['MODEL_BRIEF'])
                return subprocess.CompletedProcess(command, launcher_rc, stdout='', stderr='')
            if command[0] == 'python3' and command[1].endswith('wait-drive-session.py'):
                calls.append('prepare')
                return subprocess.CompletedProcess(command, 0, stdout=json.dumps(pointer) + '\n', stderr='')
            return real_run(command, **kwargs)
        workspace = self.root / 'workspace'
        (workspace / 'scripts/lib').mkdir(parents=True)
        (workspace / 'scripts/launch-codex.sh').write_text('# fixture launcher, never executed\n')
        (workspace / 'scripts/lib/provider-identity-from-output.mjs').write_text('// fixture\n')
        output = io.StringIO()
        patches = [patch.dict(os.environ, {'PODCAST_WORKSPACE_ROOT': str(workspace)}),
                   patch.object(m, 'require_development_host'), patch.object(m.datetime, 'datetime', Clock),
                   patch.object(m.subprocess, 'run', side_effect=runner), patch.object(m, 'alert_friday_stop'),
                   helper.offline_methods(m, pointer, method_ids), contextlib.redirect_stdout(output)]
        if verifier: patches.append(patch.object(m, 'verify_upload_receipt', side_effect=verifier))
        if hasattr(m, 'publish_failure_notice'):
            # JP-7 (mac-local) also files a STOP notice; record it, never reach Drive in tests.
            patches.append(patch.object(m, 'publish_failure_notice', side_effect=lambda *a: calls.append('failure_notice')))
        with contextlib.ExitStack() as stack:
            for item in patches: stack.enter_context(item)
            code = m.main(['--state-root', str(self.root / 'state'), '--run-root', str(self.root / 'runs')])
        return code, json.loads(output.getvalue()), calls

    def test_real_controller_path_accepts_detail_receipt_and_first_feed_reverifies(self):
        code, result, calls = self.run_main()
        self.assertEqual((code, result['status']), (0, 'DONE'), result.get('reason'))
        self.assertEqual(calls, ['prepare', 'launcher'])
        state = json.loads((self.root / 'state/2026-11-06-fri-1.json').read_bytes())
        upload = state['upload']
        receipt_path = Path(upload['original_receipt']['path'])
        raw = receipt_path.read_bytes()
        self.assertEqual(upload['original_receipt']['sha256'], hashlib.sha256(raw).hexdigest())
        self.assertEqual(upload['external_mutations_detail'], json.loads(raw)['external_mutations'])
        self.assertIs(type(upload['external_mutations']), int)
        self.assertEqual(upload['external_mutations'], json.loads(raw)['external_mutation_count'])
        self.assertEqual(len(upload['model_attempts']), 1)
        episode, final = m.first_feed(self.root / 'state', '2026-11-06')
        self.assertEqual((episode, final), ('ep70', upload['final_manifest_path']))
        # R1: first_feed re-reads the original receipt bytes; any change after DONE stops feed 2.
        receipt_path.write_bytes(raw + b'\n')
        with self.assertRaisesRegex(ValueError, 'STORED_UPLOAD_ORIGINAL_RECEIPT_SHA_MISMATCH'):
            m.first_feed(self.root / 'state', '2026-11-06')
        receipt_path.write_bytes(raw)
        state_path = self.root / 'state/2026-11-06-fri-1.json'
        edited = json.loads(state_path.read_bytes()); edited['upload']['external_mutations'] -= 1
        state_path.write_text(json.dumps(edited))
        with self.assertRaisesRegex(ValueError, 'STORED_UPLOAD_DIFFERS_FROM_ORIGINAL_RECEIPT'):
            m.first_feed(self.root / 'state', '2026-11-06')
        history = json.loads((self.root / 'state/inbox/feed-status.json').read_text())['attempts']
        finished = [row for row in history if row['phase'] == 'upload' and row['result'] != 'STARTED']
        # Model attempt and controller delivery records: both DONE with no unknown write left.
        self.assertEqual({(row['result'], row['unknown_write']) for row in finished}, {('DONE', False)})

    def test_base_rejection_state_is_recovered_read_only_by_receipt_sha(self):
        def base_consumer(ready, delivered, *_):
            raise ValueError('EXTERNAL_MUTATION_COUNT_MISSING')  # the 12/4 controller outcome
        code, result, calls = self.run_main(verifier=base_consumer)
        self.assertEqual((code, result['status']), (3, 'STOPPED'))
        self.assertEqual([c for c in calls if c != 'failure_notice'], ['prepare', 'launcher'])  # no fallback model, no resend
        state_path = self.root / 'state/2026-11-06-fri-1.json'
        state = json.loads(state_path.read_bytes())
        self.assertEqual(state['upload']['model_attempts'][0]['reason'], 'EXTERNAL_MUTATION_COUNT_MISSING')
        receipt = Path(state['upload']['model_attempts'][0]['receipt'])
        receipt_raw, before = receipt.read_bytes(), state_path.read_bytes()
        with self.assertRaisesRegex(ValueError, 'FIRST_FEED_UPLOAD_UNKNOWN_REQUIRES_READBACK'):
            m.first_feed(self.root / 'state', '2026-11-06')
        wrong = m.recover_readback(self.root / 'state', '2026-11-06-fri-1', receipt, '0' * 64)
        self.assertEqual(wrong['status'], 'STOPPED'); self.assertEqual(state_path.read_bytes(), before)
        recovered = m.recover_readback(self.root / 'state', '2026-11-06-fri-1', receipt, hashlib.sha256(receipt_raw).hexdigest())
        self.assertEqual((recovered['status'], recovered['new_external_mutations'], recovered['models']), ('DONE', 0, 0),
                         recovered.get('reason'))
        self.assertEqual(receipt.read_bytes(), receipt_raw)
        self.assertEqual((self.root / 'state/2026-11-06-fri-1.before-readback.json').read_bytes(), before)
        done = json.loads(state_path.read_bytes())
        self.assertIs(type(done['upload']['external_mutations']), int)
        self.assertEqual(done['upload']['original_receipt']['sha256'], hashlib.sha256(receipt_raw).hexdigest())
        self.assertEqual(m.first_feed(self.root / 'state', '2026-11-06')[0], 'ep70')
        self.assertEqual([c for c in calls if c != 'failure_notice'], ['prepare', 'launcher'])

    def test_real_controller_path_rejects_bad_detail_without_resend(self):
        original = fake_uploader_writes_receipt
        def tampered(helper, brief_path):
            receipt = original(helper, brief_path)
            receipt['external_mutation_count'] = receipt['external_mutation_count'] - 1
            receipt['external_mutations'] = receipt['external_mutations'][:-1]
            import re
            Path(re.search(r'收據：`([^`]+)`', Path(brief_path).read_text())[1]).write_text(json.dumps(receipt))
            return receipt
        with patch(__name__ + '.fake_uploader_writes_receipt', tampered):
            code, result, calls = self.run_main()
        self.assertEqual((code, result['status']), (3, 'STOPPED'))
        self.assertEqual([c for c in calls if c != 'failure_notice'], ['prepare', 'launcher'])
        state = json.loads((self.root / 'state/2026-11-06-fri-1.json').read_bytes())
        self.assertEqual(state['status'], 'STOPPED')
        self.assertNotIn('external_mutations', state['upload'])  # not normalized, never zero
        with self.assertRaises(ValueError):
            m.first_feed(self.root / 'state', '2026-11-06')


    def test_r1_write_reply_must_be_returned_with_the_same_id(self):
        import copy
        ready, receipt, trace = self.build()
        n = receipt['external_mutation_count']
        legacy = {k: v for k, v in receipt.items() if k != 'external_mutation_count'}
        legacy['external_mutations'] = n
        writes = [i for i, e in enumerate(trace['events']) if e['tool'] in m.MUTATION_TOOLS]
        packet = writes[-1]
        upload = next(i for i in writes if trace['events'][i]['tool'].endswith('upload_file'))
        folder = next(i for i in writes if trace['events'][i]['tool'].endswith('create_folder'))
        def lost(e): e.pop('result'); e['error'] = 'LOST_RESPONSE_SYNTHETIC'
        def failed(e): e['result']['isError'] = True
        def other(e): e['result']['structuredContent']['id'] = 'other-synthetic-id'
        def empty(e): e['result']['structuredContent'] = {}
        for at in (packet, upload, folder):
            for change in (lost, failed, other, empty):
                with self.subTest(tool=trace['events'][at]['tool'], change=change.__name__):
                    bad = copy.deepcopy(trace); change(bad['events'][at])
                    with self.assertRaisesRegex(ValueError, 'EVENT_MUTATION_REPLY_UNVERIFIED|EVENT_UPLOAD_ID_MISMATCH|'
                                                'EVENT_FOLDER_CREATE_NOT_ABSENT_OR_REPEATED'):
                        m.verify_upload_receipt(ready, self.write(copy.deepcopy(legacy), bad))
                    # Same change mirrored into the per-call detail is still refused.
                    synced = copy.deepcopy(receipt)
                    item = synced['external_mutations'][writes.index(at)]
                    if 'result' in bad['events'][at]: item['result'] = copy.deepcopy(bad['events'][at]['result'])
                    with self.assertRaises(ValueError):
                        m.verify_upload_receipt(ready, self.write(synced, bad))

    def test_r1_method_readback_id_must_be_the_planned_id(self):
        import copy
        ready, receipt, trace = self.build()
        planned = receipt['verified_methods'][0]['file_id']
        self.assertEqual(receipt['verified_methods'][0]['drive_id'], planned)
        bad = copy.deepcopy(receipt); bad['verified_methods'][0]['drive_id'] = 'substitute-method-id'
        swapped = json.loads(json.dumps(trace).replace(planned, 'substitute-method-id'))
        with self.assertRaisesRegex(ValueError, 'METHOD_READBACK_INCOMPLETE'):
            m.verify_upload_receipt(ready, self.write(bad, swapped))

    def test_r1_packet_final_readback_must_be_last(self):
        import copy
        ready, receipt, trace = self.build()
        final = json.loads(Path(receipt['final_manifest_path']).read_bytes())
        ident = receipt['verified_files'][0]['drive_id']
        extra = [copy.deepcopy(e) for e in trace['events'] if e['tool'] in {'google_drive.get_file_metadata', 'google_drive.fetch'}
                 and (e['arguments'].get('fileId') == ident or '/' + ident + '/' in e['arguments'].get('url', ''))][-2:]
        self.assertEqual(len(extra), 2)
        tail = {**trace, 'events': trace['events'] + extra}
        with self.assertRaisesRegex(ValueError, 'PACKET_FINAL_READBACK_NOT_LAST'):
            m.verify_upload_receipt(ready, self.write(copy.deepcopy(receipt), tail))
        self.assertTrue(final['files'][-1]['publish_last'])

    def test_r1_conflicting_retained_original_never_writes_a_done_audit(self):
        def base_consumer(ready, delivered, *_):
            raise ValueError('EXTERNAL_MUTATION_COUNT_MISSING')
        self.run_main(verifier=base_consumer)
        state = self.root / 'state'
        state_path = state / '2026-11-06-fri-1.json'
        before = state_path.read_bytes()
        receipt = Path(json.loads(before)['upload']['model_attempts'][0]['receipt'])
        (state / '2026-11-06-fri-1.before-readback.json').write_text('{"different":"original"}\n')
        result = m.recover_readback(state, '2026-11-06-fri-1', receipt, hashlib.sha256(receipt.read_bytes()).hexdigest())
        self.assertEqual(result['status'], 'STOPPED')
        self.assertIn('RECOVERY_ORIGINAL_STATE_CHANGED', result['reason'])
        audits = [json.loads(p.read_bytes()) for p in state.glob('2026-11-06-fri-1.readback-*.json')]
        self.assertEqual([a['status'] for a in audits], ['STOPPED'])
        self.assertEqual(state_path.read_bytes(), before)

    def test_r1_integer_receipt_cannot_carry_its_own_original_receipt(self):
        original = fake_uploader_writes_receipt
        def integer(helper, brief_path):
            import re
            receipt = original(helper, brief_path)
            receipt['external_mutations'] = receipt.pop('external_mutation_count')
            receipt['original_receipt'] = {'path': '/forged/receipt.json', 'sha256': '0' * 64}
            Path(re.search(r'收據：`([^`]+)`', Path(brief_path).read_text())[1]).write_text(json.dumps(receipt))
            return receipt
        with patch(__name__ + '.fake_uploader_writes_receipt', integer):
            code, result, calls = self.run_main()
        self.assertEqual((code, result['status']), (0, 'DONE'), result.get('reason'))
        upload = json.loads((self.root / 'state/2026-11-06-fri-1.json').read_bytes())['upload']
        path = Path(upload['original_receipt']['path'])
        self.assertTrue(path.is_absolute() and path.name == 'upload-receipt.json')
        self.assertEqual(upload['original_receipt']['sha256'], hashlib.sha256(path.read_bytes()).hexdigest())
        self.assertNotIn('external_mutations_detail', upload)
        self.assertEqual(m.first_feed(self.root / 'state', '2026-11-06')[0], 'ep70')

    def test_r1_capacity_failure_followed_by_a_new_turn_stops_without_second_model(self):
        stdout = ('{"type":"thread.started","thread_id":"t"}\n{"type":"turn.started"}\n'
                  '{"type":"turn.failed","error":{"message":"model is at capacity"}}\n{"type":"turn.started"}\n')
        code, result, calls = self.run_main(
            launcher=lambda command, kwargs: subprocess.CompletedProcess(command, 1, stdout=stdout, stderr=''))
        self.assertEqual((code, result['status']), (3, 'STOPPED'))
        self.assertEqual([c for c in calls if c != 'failure_notice'], ['prepare', 'launcher'])
        state = json.loads((self.root / 'state/2026-11-06-fri-1.json').read_bytes())
        self.assertEqual([a['model'] for a in state['upload']['model_attempts']], ['gpt-6.1-sol'])
        self.assertNotEqual(state['upload']['model_attempts'][0]['status'], 'CAPACITY')

    # --- #208 R2 review findings (offline fixtures only) ---
    def as_integer(self, receipt):
        out = {k: v for k, v in receipt.items() if k != 'external_mutation_count'}
        out['external_mutations'] = receipt['external_mutation_count']
        return out

    def test_r2_explicit_failure_or_ambiguous_reply_stops_in_both_count_forms(self):
        import copy
        ready, receipt, trace = self.build()
        writes = [i for i, e in enumerate(trace['events']) if e['tool'] in m.MUTATION_TOOLS]
        by_tool = {}
        for i in writes: by_tool.setdefault(trace['events'][i]['tool'].rsplit('.', 1)[1], i)
        def success_false(e): e['result']['structuredContent']['success'] = False
        def is_error_null(e): e['result']['isError'] = None
        def is_error_absent(e): e['result'].pop('isError')
        def payload_error(e): e['result']['structuredContent']['error'] = 'quota'
        def nested_failed(e): e['result']['structuredContent']['structuredContent'] = {'id': e['result']['structuredContent']['id'], 'success': False}
        def nested_other_id(e): e['result']['structuredContent']['structuredContent'] = {'id': 'other-synthetic-id', 'success': True}
        def nested_not_object(e): e['result']['structuredContent']['structuredContent'] = 'ok'
        for tool, at in sorted(by_tool.items()):
            for change in (success_false, is_error_null, is_error_absent, payload_error, nested_failed, nested_other_id, nested_not_object):
                with self.subTest(tool=tool, change=change.__name__):
                    bad = copy.deepcopy(trace); change(bad['events'][at])
                    detail = copy.deepcopy(receipt)
                    detail['external_mutations'][writes.index(at)]['result'] = copy.deepcopy(bad['events'][at]['result'])
                    for form in (self.as_integer(copy.deepcopy(receipt)), detail):
                        with self.assertRaisesRegex(ValueError, 'EVENT_MUTATION_REPLY_UNVERIFIED|EXTERNAL_MUTATION_DETAIL_UNVERIFIED'):
                            m.verify_upload_receipt(ready, self.write(form, bad))
        # The unchanged nested shape (12/4 upload style: inner id + success true) stays valid.
        good = copy.deepcopy(trace)
        for at in writes:
            sc = good['events'][at]['result']['structuredContent']
            sc['structuredContent'] = {'id': sc['id'], 'success': True}
        self.assertEqual(m.verify_upload_receipt(ready, self.write(self.as_integer(copy.deepcopy(receipt)), good))['status'], 'DONE')

    def method_write(self, trace, receipt, stale=b'stale method bytes\n'):
        """Insert a before raw (other SHA) + same-ID update ahead of the method's final readback."""
        import base64, copy
        final = json.loads(Path(receipt['final_manifest_path']).read_bytes())
        ident = receipt['verified_methods'][0]['drive_id']
        row = next(r for r in final['method_candidates'] if r['file_name'] == receipt['verified_methods'][0]['file_name'])
        at = next(i for i, e in enumerate(trace['events']) if e['tool'] == 'google_drive.get_file_metadata'
                  and e['arguments']['fileId'] == ident)
        meta = copy.deepcopy(trace['events'][at]); meta['result']['structuredContent']['size'] = str(len(stale))
        before = {'tool': 'google_drive.fetch', 'arguments': {'url': 'https://drive.google.com/file/d/' + ident + '/view',
                  'download_raw_file': True, 'include_base64': True}, 'result': {'isError': False, 'structuredContent': {
                  'id': ident, 'b64_string': base64.b64encode(stale).decode(), 'file_size_bytes': len(stale)}}}
        update = {'tool': 'google_drive.update_file', 'arguments': {'fileId': ident, 'file_uri': row['local_path'],
                  'mime_type': row['mime_type']}, 'result': {'isError': False, 'structuredContent': {'id': ident, 'success': True}}}
        out = copy.deepcopy(trace); out['events'][at:at] = [meta, before, update]
        return out, ident, hashlib.sha256(stale).hexdigest()

    def test_r2_method_write_is_bound_to_plan_action_and_before_raw_sha(self):
        import copy
        ready, receipt, trace = self.build()
        legacy = self.as_integer(receipt); legacy['external_mutations'] += 1
        written, ident, stale_sha = self.method_write(trace, receipt)
        plan = next(r for r in ready['method_plan']['methods'] if r['file_id'] == ident)
        self.assertEqual(plan['operation'], 'reuse')
        # reuse plan: a different before raw plus an update is a hidden write.
        with self.assertRaisesRegex(ValueError, 'EVENT_METHOD_BEFORE_RAW_NOT_PLANNED'):
            m.verify_upload_receipt(ready, self.write(copy.deepcopy(legacy), written))
        # reuse plan: an update after an exact before raw is still not a planned action.
        same, _, _ = self.method_write(trace, receipt, stale=Path(next(
            r for r in json.loads(Path(receipt['final_manifest_path']).read_bytes())['method_candidates']
            if r['file_name'] == receipt['verified_methods'][0]['file_name'])['local_path']).read_bytes())
        with self.assertRaisesRegex(ValueError, 'EVENT_METHOD_ACTION_NOT_PLANNED'):
            m.verify_upload_receipt(ready, self.write(copy.deepcopy(legacy), same))
        # update plan from exactly that before SHA: DONE.
        planned = copy.deepcopy(ready)
        row = next(r for r in planned['method_plan']['methods'] if r['file_id'] == ident)
        row.update(operation='update', before_sha256=stale_sha)
        ok = copy.deepcopy(legacy); ok['verified_methods'][0]['before_sha256'] = stale_sha
        self.assertEqual(m.verify_upload_receipt(planned, self.write(ok, written))['status'], 'DONE')
        # update plan but a different pre-write raw SHA: refused.
        row['before_sha256'] = 'e' * 64
        drift = copy.deepcopy(legacy); drift['verified_methods'][0]['before_sha256'] = 'e' * 64
        with self.assertRaisesRegex(ValueError, 'EVENT_METHOD_BEFORE_RAW_NOT_PLANNED'):
            m.verify_upload_receipt(planned, self.write(drift, written))
        # update plan without the update: refused, never counted as done.
        row['before_sha256'] = stale_sha
        missing = copy.deepcopy(receipt); missing['verified_methods'][0]['before_sha256'] = stale_sha
        with self.assertRaisesRegex(ValueError, 'EVENT_METHOD_BEFORE_RAW_NOT_PLANNED|EVENT_METHOD_PLANNED_UPDATE_MISSING'):
            m.verify_upload_receipt(planned, self.write(missing, trace))

    def test_r2_recovery_interruptions_never_leave_a_false_done_and_resume_safely(self):
        def base_consumer(ready, delivered, *_):
            raise ValueError('EXTERNAL_MUTATION_COUNT_MISSING')
        self.run_main(verifier=base_consumer)
        state = self.root / 'state'
        state_path = state / '2026-11-06-fri-1.json'
        pristine = {p.name: p.read_bytes() for p in state.iterdir() if p.is_file()}
        original = state_path.read_bytes()
        receipt = Path(json.loads(original)['upload']['model_attempts'][0]['receipt'])
        receipt_raw = receipt.read_bytes(); pin = hashlib.sha256(receipt_raw).hexdigest()
        lock = state / '2026-11-06-fri-1.lock'

        class Crash(BaseException):
            pass
        def invariants():
            current = state_path.read_bytes()
            done = json.loads(current)['status'] == 'DONE'
            self.assertTrue(current == original or done)
            retained = state / '2026-11-06-fri-1.before-readback.json'
            if retained.exists(): self.assertEqual(retained.read_bytes(), original)
            for audit in state.glob('2026-11-06-fri-1.readback-*.json'):
                value = json.loads(audit.read_bytes())
                if value['status'] == 'DONE':
                    self.assertTrue(done, audit.name)
                    self.assertEqual(value['committed_state_sha256'], hashlib.sha256(current).hexdigest())
                else:  # COMMITTING / INTERRUPTED / STOPPED are never success claims
                    self.assertIn(value['status'], {'COMMITTING', 'INTERRUPTED', 'STOPPED'})
                    if value['status'] == 'COMMITTING' and not done:
                        self.assertNotEqual(value['committed_state_sha256'], hashlib.sha256(current).hexdigest())
            self.assertEqual(receipt.read_bytes(), receipt_raw)
            return done
        cases = [('fsync', 1), ('link', 1), ('link', 2), ('replace', 1), ('replace', 2)]
        for name, nth in cases:
            with self.subTest(crash=f'{name}#{nth}'):
                for p in list(state.iterdir()):
                    if p.is_file() and p.name not in pristine and not p.name.endswith('.lock'): p.unlink()
                for p_name, raw in pristine.items():
                    if not p_name.endswith('.lock'): (state / p_name).write_bytes(raw)
                inode = lock.stat().st_ino
                real = getattr(m.os, name); seen = []
                def crashing(*args, **kwargs):
                    seen.append(1)
                    if len(seen) == nth: raise Crash(name)
                    return real(*args, **kwargs)
                with patch.object(m.os, name, crashing):
                    with self.assertRaises(Crash):
                        m.recover_readback(state, '2026-11-06-fri-1', receipt, pin)
                done = invariants()
                self.assertEqual(lock.stat().st_ino, inode)
                again = m.recover_readback(state, '2026-11-06-fri-1', receipt, pin)
                self.assertEqual(again['status'], 'ALREADY_DONE' if done else 'DONE', again.get('reason'))
                if done:  # the interrupted commit is finalized by the resumed call
                    self.assertEqual(m.recover_readback(state, '2026-11-06-fri-1', receipt, pin)['status'], 'ALREADY_DONE')
                self.assertTrue(invariants())
                audits = [json.loads(p.read_bytes())['status'] for p in sorted(state.glob('2026-11-06-fri-1.readback-*.json'))]
                self.assertEqual(audits.count('DONE'), 1, audits)
                self.assertLessEqual(set(audits), {'DONE', 'INTERRUPTED'})  # no COMMITTING left after resume
                self.assertEqual(lock.stat().st_ino, inode)
                self.assertEqual(m.first_feed(state, '2026-11-06')[0], 'ep70')

    # --- #208 R4 (review-r3 #1, #2): offline synthetic fixtures only ---
    def test_r4_result_level_or_deeper_failure_stops_in_both_count_forms(self):
        import copy
        ready, receipt, trace = self.build()
        writes = [i for i, e in enumerate(trace['events']) if e['tool'] in m.MUTATION_TOOLS]
        by_tool = {}
        for i in writes: by_tool.setdefault(trace['events'][i]['tool'].rsplit('.', 1)[1], i)
        by_tool['packet'] = writes[-1]
        def result_error(e): e['result']['error'] = {'code': 403, 'message': 'synthetic quota'}
        def result_success_false(e): e['result']['success'] = False
        def deep_success_false(e):
            sc = e['result']['structuredContent']
            sc['structuredContent'] = {'id': sc['id'], 'success': True, 'structuredContent': {'success': False}}
        def deep_error(e):
            sc = e['result']['structuredContent']
            sc['structuredContent'] = {'id': sc['id'], 'structuredContent': {'error': 'partial'}}
        def deep_other_id(e):
            sc = e['result']['structuredContent']
            sc['structuredContent'] = {'structuredContent': {'id': 'other-synthetic-id'}}
        for tool, at in sorted(by_tool.items()):
            for change in (result_error, result_success_false, deep_success_false, deep_error, deep_other_id):
                with self.subTest(tool=tool, change=change.__name__):
                    bad = copy.deepcopy(trace); change(bad['events'][at])
                    detail = copy.deepcopy(receipt)
                    detail['external_mutations'][writes.index(at)]['result'] = copy.deepcopy(bad['events'][at]['result'])
                    for form in (self.as_integer(copy.deepcopy(receipt)), detail):
                        with self.assertRaisesRegex(ValueError, 'EVENT_MUTATION_REPLY_UNVERIFIED|EXTERNAL_MUTATION_DETAIL_UNVERIFIED'):
                            m.verify_upload_receipt(ready, self.write(form, bad))
        # Consistent replies (incl. a deeper layer that agrees) stay DONE.
        good = copy.deepcopy(trace)
        for at in writes:
            sc = good['events'][at]['result']['structuredContent']
            sc['structuredContent'] = {'id': sc['id'], 'success': True, 'structuredContent': {'id': sc['id'], 'success': True}}
        self.assertEqual(m.verify_upload_receipt(ready, self.write(self.as_integer(copy.deepcopy(receipt)), good))['status'], 'DONE')

    def test_r4_controller_stops_on_result_level_failure_without_resend(self):
        original = fake_uploader_writes_receipt
        def failed_packet(helper, brief_path):
            import re
            receipt = original(helper, brief_path)
            trace_path = Path(receipt['event_log_path']); trace = json.loads(trace_path.read_bytes())
            at = max(i for i, e in enumerate(trace['events']) if e['tool'] == 'google_drive.update_file')
            trace['events'][at]['result']['error'] = {'code': 409, 'message': 'synthetic conflict'}
            receipt['external_mutations'][-1]['result'] = trace['events'][at]['result']
            helper.change_trace(receipt, trace)
            Path(re.search(r'收據：`([^`]+)`', Path(brief_path).read_text())[1]).write_text(json.dumps(receipt))
            return receipt
        with patch(__name__ + '.fake_uploader_writes_receipt', failed_packet):
            code, result, calls = self.run_main()
        self.assertEqual((code, result['status']), (3, 'STOPPED'))
        self.assertEqual([c for c in calls if c != 'failure_notice'], ['prepare', 'launcher'])
        state = json.loads((self.root / 'state/2026-11-06-fri-1.json').read_bytes())
        self.assertEqual(state['upload']['model_attempts'][0]['reason'], 'EVENT_MUTATION_REPLY_UNVERIFIED')
        self.assertNotIn('external_mutations', state['upload'])

    def test_r4_new_metadata_after_before_raw_voids_it_for_the_write(self):
        import copy
        ready, receipt, trace = self.build()
        legacy = self.as_integer(receipt); legacy['external_mutations'] += 1
        written, ident, stale_sha = self.method_write(trace, receipt)
        planned = copy.deepcopy(ready)
        next(r for r in planned['method_plan']['methods'] if r['file_id'] == ident).update(operation='update', before_sha256=stale_sha)
        ok = copy.deepcopy(legacy); ok['verified_methods'][0]['before_sha256'] = stale_sha
        self.assertEqual(m.verify_upload_receipt(planned, self.write(copy.deepcopy(ok), written))['status'], 'DONE')
        update_at = next(i for i, e in enumerate(written['events']) if e['tool'] == 'google_drive.update_file'
                         and e['arguments'].get('fileId') == ident)
        before_meta = written['events'][update_at - 2]
        self.assertEqual(before_meta['tool'], 'google_drive.get_file_metadata')
        def moved(meta): meta['result']['structuredContent']['parent_ids'] = [m.INBOX_FOLDER]
        def resized(meta): meta['result']['structuredContent']['size'] = '999999'
        same = copy.deepcopy(written); same['events'].insert(update_at, copy.deepcopy(before_meta))
        # Re-reading identical metadata does not change the proven scope: still DONE.
        self.assertEqual(m.verify_upload_receipt(planned, self.write(copy.deepcopy(ok), same))['status'], 'DONE')
        for change in (moved, resized):
            with self.subTest(change=change.__name__):
                bad = copy.deepcopy(written)
                meta = copy.deepcopy(before_meta); change(meta)
                bad['events'].insert(update_at, meta)  # newer metadata between before raw and write
                with self.assertRaisesRegex(ValueError, 'EVENT_UPDATE_REQUIRES_UNIQUE_BEFORE_RAW'):
                    m.verify_upload_receipt(planned, self.write(copy.deepcopy(ok), bad))

if __name__ == '__main__': unittest.main()
