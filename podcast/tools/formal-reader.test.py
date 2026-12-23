import sys
sys.dont_write_bytecode = True
import copy, importlib.util, io, json, hashlib, base64, subprocess, tempfile, unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('formal_reader', Path(__file__).parent / 'lib/drive-session/formal-reader.py')
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
sha = lambda raw: hashlib.sha256(raw).hexdigest()


class ReaderTest(unittest.TestCase):
    def collect(self, root, request=None):
        with patch.object(m, 'ROOT', root), patch.object(m.socket, 'gethostname', return_value='Mac-mini.local'):
            return m.collect(request or {'episode': 'auto', 'air_date': '2026-10-30', 'slot': 'fri'})

    def materials_tree(self, root):
        def put(rel, raw):
            p = root/rel; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(raw)
        put('episode-registry.json', json.dumps({'active_episode': 'ep68', 'episodes': {
            'ep68': {'episode': 68, 'air_date': '2026-10-30', 'slot_type': 'fri', 'status': 'in_production'},
            'ep66': {'episode': 66, 'air_date': '2026-10-23', 'slot_type': 'fri', 'status': 'published'},
            'ep64': {'episode': 64, 'air_date': '2026-10-16', 'slot_type': 'fri', 'status': 'published'}}}).encode())
        put('ep66/deliverables.json', json.dumps({'artifacts':{'weekly_taiwan_watch':{
            'html':'每週台股大小事/EP66-cards.html', 'images':['每週台股大小事/EP66-cards-01.png']}}}).encode())
        put('ep66/每週台股大小事/EP66-cards.html', b'<html>original</html>')
        put('ep66/每週台股大小事/EP66-cards-01.png', bytes([137,80,78,71,0,255]))
        put('ep68/下週族群風向/card-data.json', b'{"episode":"ep68"}')
        font = b'\x00\xfffont binary'
        put('vendor/fonts/Gloock-Regular.ttf', font)
        put('vendor/fonts/SOURCE.json', json.dumps({'files':[{'file':'Gloock-Regular.ttf','sha256':sha(font)}]}).encode())
        for rel in ['ep64/每週台股大小事/EP64-cards.png', 'ep66/other/EP66-private.png',
                    'ep66/每週台股大小事/EP66-thumb.png', 'ep66/每週台股大小事/secret.png',
                    'vendor/fonts/private.ttf', 'ep68/private.bin', 'ep68/audio.mp3']:
            put(rel,b'EXCLUDED')
        return put

    def test_current_audience_and_intake_are_exact_and_other_episode_is_excluded(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);put=self.materials_tree(root)
            put('ep68/audience-brief.json',b'{"stock_id":"9999"}')
            put('ep68/editorial-intake.json',b'{"stock_id":"2330"}')
            put('ep62/audience-brief.json',b'{"stock_id":"8888"}')
            rows={row['path']:row for row in self.collect(root)['files']}
            for name in ('ep68/audience-brief.json','ep68/editorial-intake.json'):
                self.assertEqual(base64.b64decode(rows[name]['base64']),(root/name).read_bytes())
                self.assertEqual(rows[name]['sha256'],sha((root/name).read_bytes()))
            self.assertNotIn('ep62/audience-brief.json',rows)

    def test_card_html_images_and_exact_font_catalog_are_byte_bound_and_other_binary_excluded(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);self.materials_tree(root)
            result=self.collect(root)
            rows={r['path']:r for r in result['files']}
            for rel in ['ep66/每週台股大小事/EP66-cards.html','ep66/每週台股大小事/EP66-cards-01.png',
                        'ep68/下週族群風向/card-data.json','vendor/fonts/Gloock-Regular.ttf']:
                self.assertIn(rel,rows)
                raw=base64.b64decode(rows[rel]['base64'])
                self.assertEqual((raw,len(raw),sha(raw)),((root/rel).read_bytes(),rows[rel]['bytes'],rows[rel]['sha256']))
            self.assertFalse(any(base64.b64decode(r['base64'])==b'EXCLUDED' for r in rows.values()))

    def test_card_size_limits_keep_research_and_font_sha_drift_rejects(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);put=self.materials_tree(root)
            with patch.object(m,'MAX_CARD_FILE',3):
                result=self.collect(root)
            self.assertIn('episode-registry.json',[r['path'] for r in result['files']])
            self.assertTrue(any(':capacity' in gap for gap in result['card_gaps']))
            with patch.object(m,'MAX_CARD_TOTAL',16):
                bounded=self.collect(root)
            self.assertIn('episode-registry.json',[r['path'] for r in bounded['files']])
            self.assertTrue(any(':capacity' in gap for gap in bounded['card_gaps']))
            put('vendor/fonts/Gloock-Regular.ttf',b'wrong binary')
            result=self.collect(root)
            self.assertIn('vendor/fonts/Gloock-Regular.ttf:sha_mismatch',result['card_gaps'])
            self.assertNotIn('vendor/fonts/Gloock-Regular.ttf',[r['path'] for r in result['files']])
            self.assertIn('episode-registry.json',[r['path'] for r in result['files']])

    def test_card_symlink_and_reference_escape_do_not_expand_binary_allowlist(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);put=self.materials_tree(root)
            put('ep68/下週族群風向/card-data.json',json.dumps({'refs':[
                {'path':'ep68/private.bin','sha256':sha(b'EXCLUDED')},
                {'path':'../../outside.png','sha256':sha(b'EXCLUDED')}]}).encode())
            put('ep66/deliverables.json',json.dumps({'artifacts':{'weekly_taiwan_watch':{'images':['每週台股大小事/EP66-linked.png']}}}).encode())
            (root/'ep66/每週台股大小事/EP66-linked.png').symlink_to(root/'ep68/private.bin')
            result=self.collect(root)
            self.assertFalse(any(r['path'].endswith(('private.bin','linked.png')) for r in result['files']))
            self.assertTrue(any(':symlink' in gap for gap in result['card_gaps']))

    def test_previous_friday_ambiguity_is_a_hard_stop(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);put=self.materials_tree(root)
            registry=json.loads((root/'episode-registry.json').read_bytes())
            registry['episodes']['ep64']['air_date']='2026-10-23'
            put('episode-registry.json',json.dumps(registry).encode())
            with self.assertRaisesRegex(ValueError,'PREVIOUS_FRIDAY_AMBIGUOUS'):
                self.collect(root)

    def test_card_reference_errors_and_noncanonical_paths_are_gaps(self):
        for path, expected in [('ep68/named.json','sha_mismatch'),('ep68//named.json','escape'),
                               ('ep68/../ep68/named.json','escape'),('../../outside.json','escape')]:
            with self.subTest(path=path), tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp);put=self.materials_tree(root)
                put('ep68/named.json',b'{}')
                put('ep68/下週族群風向/card-data.json',json.dumps({'refs':[{'path':path,'sha256':sha(b'wrong') }]}).encode())
                result=self.collect(root)
                self.assertIn(path+':'+expected,result['card_gaps'])
                self.assertIn('episode-registry.json',[r['path'] for r in result['files']])
                self.assertNotIn('ep68/named.json',[r['path'] for r in result['files']])

    def test_card_reads_only_exact_plan_paths_and_keeps_readback_provenance(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);put=self.materials_tree(root)
            for rel in ['ep66/每週台股大小事/EP66-undeclared.png',
                        'ep68/下週族群風向/secret.json', 'ep68/下週族群風向/deep/named.json']:
                put(rel,b'UNPLANNED')
            put('ep68/下週族群風向/card-data.json',json.dumps({'refs':[{
                'path':'ep68/下週族群風向/deep/named.json','sha256':sha(b'UNPLANNED')}]}).encode())
            result=self.collect(root)
            self.assertFalse(any(base64.b64decode(r['base64'])==b'UNPLANNED' for r in result['files']))
            for r in result['files']:
                if r['path'].endswith(('.html','.png','card-data.json')):
                    self.assertEqual(r['readback']['host'],'Mac-mini')
                    self.assertEqual(r['readback']['path'],'/Volumes/JCV-Projects/runtime/jcv-podcast/podcast/'+r['path'])
                    self.assertEqual(r['readback']['sha256'],r['sha256'])
                    self.assertEqual(r['readback']['validation'],'formal-readonly-original-bytes; no external verification')

    def test_font_missing_or_unpinned_catalog_is_gap_and_binary_is_omitted(self):
        for fault in ('missing','invalid','unlisted','duplicate'):
            with self.subTest(fault=fault), tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp);put=self.materials_tree(root)
                catalog=root/'vendor/fonts/SOURCE.json'
                if fault=='missing': catalog.unlink()
                elif fault=='invalid': catalog.write_bytes(b'{broken')
                elif fault=='unlisted': catalog.write_text('{"files":[]}')
                else:
                    obj=json.loads(catalog.read_bytes());obj['files']*=2;catalog.write_text(json.dumps(obj))
                result=self.collect(root)
                self.assertTrue(result['card_gaps'])
                self.assertNotIn('vendor/fonts/Gloock-Regular.ttf',[r['path'] for r in result['files']])
                self.assertIn('episode-registry.json',[r['path'] for r in result['files']])

    def test_invalid_card_json_or_read_error_is_gap(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);put=self.materials_tree(root)
            put('ep68/下週族群風向/card-data.json',b'{broken')
            result=self.collect(root)
            self.assertIn('ep68/下週族群風向/card-data.json:invalid',result['card_gaps'])
            self.assertIn('episode-registry.json',[r['path'] for r in result['files']])

    def test_only_authority_selected_prior_transcript_is_collected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            def put(rel, value):
                target = root / rel; target.parent.mkdir(parents=True, exist_ok=True)
                raw = value if isinstance(value, bytes) else json.dumps(value).encode()
                target.write_bytes(raw)
                return {'path': rel, 'sha256': sha(raw), 'bytes': len(raw)}
            put('episode-registry.json', {'active_episode': 'ep68', 'episodes': {
                'ep68': {'air_date': '2026-10-30', 'slot_type': 'fri', 'status': 'in_production', 'previous_published_episode': 'ep67'},
                'ep67': {'air_date': '2026-10-28', 'slot_type': 'wed', 'status': 'published'}}})
            selected = put('ep67/actual-transcript.md', b'published actual')
            put('ep67/draft.md', b'unselected draft')
            selection = put('ep67/transcript-selection.g1.json', {'episode': 'ep67', 'review_status': 'human_reviewed', 'selected': selected})
            put('ep67/transcript-authority.json', {'episode': 'ep67', 'generation': 1, 'selection': selection})
            with patch.object(m, 'ROOT', root), patch.object(m.socket, 'gethostname', return_value='Mac-mini.local'):
                result = m.collect({'episode': 'auto', 'air_date': '2026-10-30', 'slot': 'fri'})
            paths = {row['path'] for row in result['files']}
            self.assertIn('ep67/transcript-authority.json', paths)
            self.assertIn('ep67/transcript-selection.g1.json', paths)
            self.assertIn('ep67/actual-transcript.md', paths)
            self.assertNotIn('ep67/draft.md', paths)




class FridayBriefRegistryPublishTest(unittest.TestCase):
    collect = ReaderTest.collect

    def test_rss_sync_to_reader_and_transport_keeps_current_pins_and_drift_stops(self):
        contract = json.loads((Path(__file__).parent / 'lib/fixtures/friday-brief-registry-publish.json').read_text())
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            registry_path = root / 'episode-registry.json'
            bound = (json.dumps(contract['registry'], ensure_ascii=False, indent=2) + '\n').encode()
            registry_path.write_bytes(bound)
            brief = root / 'ep68/cowork/brief.research.json'; brief.parent.mkdir(parents=True)
            brief.write_text(json.dumps({'episode': 'ep68', 'air_date': '2026-10-30', 'slot_type': 'fri', 'phase': 'research',
                                         'required_inputs': [{'path': 'episode-registry.json', 'sha256': sha(bound), 'bytes': len(bound)}]}))
            for name in ('published-calls.json', 'frozen-calls.json', 'forecast-contracts.json'):
                target = root / 'ep66' / name; target.parent.mkdir(parents=True, exist_ok=True); target.write_text('{}')
            rss = root / 'rss.xml'
            rss.write_text('<rss><channel><item><title>EP.67｜晚到的週三</title><guid>synthetic-ep67</guid>'
                           '<pubDate>Fri, 30 Oct 2026 10:00:00 GMT</pubDate>'
                           '<enclosure url="https://example.com/ep67.mp3" /></item></channel></rss>')
            result = subprocess.run([sys.executable, str(Path(__file__).with_name('sync-published-registry.py')),
                                     '--podcast-dir', str(root), '--rss-file', str(rss), '--write'], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual([row['episode'] for row in json.loads(result.stdout)['marked']], ['ep67'])
            raw = registry_path.read_bytes()
            self.assertNotEqual(sha(raw), sha(bound))
            snapshot = self.collect(root)
            snapshot_path = root / 'snapshot.json'; snapshot_path.write_text(json.dumps(snapshot))
            packet = subprocess.run(['node', str(Path(__file__).with_name('prepare-drive-session.mjs')),
                                     '--snapshot', str(snapshot_path), '--out', str(root / 'packet'),
                                     '--data-as-of', '2026-10-30'], capture_output=True, text=True)
            self.assertEqual(packet.returncode, 0, packet.stderr)
            ready = json.loads((root / 'packet/readiness.json').read_text())
            self.assertEqual(ready['status'], 'READY_PARTIAL')
            self.assertTrue(ready['core_ready'])
            self.assertEqual(ready['bound_input_count'], 1)
            manifest = json.loads((root / 'packet/upload-manifest.json').read_text())
            emitted = next(row for row in manifest['files'] if row['source'] == 'episode-registry.json')
            self.assertEqual(Path(emitted['local_path']).read_bytes(), raw)
            self.assertEqual(emitted['sha256'], sha(raw))
            plan = m.transport_plan(snapshot)
            row = plan['files'][0]
            self.assertEqual((row['sha256'], row['bytes']), (sha(raw), len(raw)))
            self.assertNotIn('base64', row)
            anchors = [next(r for r in plan['files'] if r['path'] == name)
                       for name in ('episode-registry.json', 'ep68/cowork/brief.research.json')]
            with patch.object(m, 'ROOT', root), patch.object(m.socket, 'gethostname', return_value='Mac-mini.local'):
                batch = m.read_source_batch({'anchors': anchors, 'rows': [{**row, 'offset': 0, 'length': len(raw)}]})
                self.assertEqual(base64.b64decode(batch['chunks'][0]['base64']), raw)
                self.assertTrue(m.read_source_batch({'anchors': anchors, 'rows': [row], 'verify_only': True})['verify_only'])
                registry_path.write_bytes(raw + b' ')
                with self.assertRaisesRegex(ValueError, 'SOURCE_CHANGED_DURING_READ: episode-registry.json'):
                    m.read_source_batch({'anchors': anchors, 'rows': [row], 'verify_only': True})
            registry_path.write_bytes(raw)
            original = Path.read_bytes
            with patch.object(Path, 'read_bytes', lambda path: raw + b' ' if path == registry_path else original(path)):
                with self.assertRaisesRegex(ValueError, 'REGISTRY_CHANGED_DURING_COLLECTION'):
                    self.collect(root)

    def test_shared_registry_binding_contract(self):
        contract = json.loads((Path(__file__).parent / 'lib/fixtures/friday-brief-registry-publish.json').read_text())
        def edits(value, changes):
            for *keys, last, replacement in changes:
                parent = value
                for key in keys: parent = parent[key]
                parent[last] = replacement
        def canonical(value, indent=2):
            return (json.dumps(value, ensure_ascii=False, indent=indent) + '\n').encode()
        for case in contract['cases']:
            with self.subTest(case=case['name']), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                before = copy.deepcopy(contract['registry']); edits(before, case.get('before', []))
                bound = canonical(before) + case.get('before_suffix', '').encode()
                ref = {'path': 'episode-registry.json', 'sha256': case.get('sha_override', sha(bound))}
                if not case.get('omit_bytes'): ref['bytes'] = len(bound) + case.get('bytes_delta', 0)
                current = copy.deepcopy(before); edits(current, case.get('after', []))
                raw = canonical(current, case.get('after_indent', 2)) + case.get('after_suffix', '').encode()
                (root / ref['path']).write_bytes(raw)
                brief = root / contract['episode'] / 'cowork/brief.research.json'
                brief.parent.mkdir(parents=True)
                brief.write_bytes(canonical({'required_inputs': [ref]}))
                own = current['episodes'][contract['episode']]
                request = {'episode': contract['episode'], 'air_date': own['air_date'], 'slot': own['slot_type']}
                if case['accepted']:
                    snapshot = self.collect(root, request)
                    row = snapshot['files'][0]
                    self.assertEqual((base64.b64decode(row['base64']), row['bytes'], row['sha256']), (raw, len(raw), sha(raw)))
                    self.assertEqual(row['readback']['sha256'], sha(raw))
                    self.assertEqual(snapshot['writes'], 0)
                    self.assertEqual((root / ref['path']).read_bytes(), raw)
                    self.assertEqual(json.loads(brief.read_bytes())['required_inputs'], [ref])
                else:
                    with self.assertRaisesRegex(ValueError, 'SOURCE_REFERENCE_BINDING_MISMATCH: episode-registry.json|ACTIVE_EPISODE_MISMATCH'):
                        self.collect(root, request)


class AppRawBriefPinsTest(unittest.TestCase):
    collect = ReaderTest.collect
    materials_tree = ReaderTest.materials_tree
    def test_named_raw_route_source_from_brief_enforces_exact_sha_and_bytes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); put = self.materials_tree(root)
            raw = b'{"synthetic_raw": true}'
            put('ep68/biaotai-raw-scan.json', raw)
            put('ep68/cowork/brief.research.json', json.dumps({'required_inputs':[
                {'path':'ep68/biaotai-raw-scan.json','sha256':sha(raw),'bytes':len(raw)}]}).encode())
            self.assertIn('ep68/biaotai-raw-scan.json', [r['path'] for r in self.collect(root)['files']])
            put('ep68/biaotai-raw-scan.json', b'{"changed": true}')
            with self.assertRaisesRegex(ValueError, 'SOURCE_REFERENCE_BINDING_MISMATCH'):
                self.collect(root)

    def test_non_macmini_hosts_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for host in ('jcv-dev', 'jcv-code-dev', 'linux-ci'):
                with self.subTest(host=host), patch.object(m, 'ROOT', root), patch.object(m.socket, 'gethostname', return_value=host):
                    with self.assertRaisesRegex(ValueError, 'FORMAL_IDENTITY_MISMATCH'):
                        m.collect({'episode': 'auto', 'air_date': '2026-10-30', 'slot': 'fri'})
                    with self.assertRaisesRegex(ValueError, 'FORMAL_IDENTITY_MISMATCH'):
                        m.read_source_batch({'rows': [{'path': 'episode-registry.json', 'offset': 0, 'length': 1}]})

if __name__ == '__main__': unittest.main()
