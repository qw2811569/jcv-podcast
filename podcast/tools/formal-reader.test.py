import sys
sys.dont_write_bytecode = True
import copy, importlib.util, io, json, hashlib, base64, os, re, subprocess, tempfile, unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('formal_reader', Path(__file__).parent / 'lib/drive-session/formal-reader.py')
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
sha = lambda raw: hashlib.sha256(raw).hexdigest()


class ReaderTest(unittest.TestCase):
    def collect(self, root, request=None):
        class Response:
            def __init__(self, value): self.value = value
            def __enter__(self): return self
            def __exit__(self, *_): pass
            def read(self): return self.value.encode()
        with patch.object(m, 'ROOT', root), patch.object(m.urllib.request, 'urlopen', side_effect=lambda request, timeout: Response(m.IDENTITY[request.full_url.split('/computeMetadata/v1/')[1]])):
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
                    self.assertEqual(r['readback']['host'],'jcv-dev')
                    self.assertEqual(r['readback']['path'],'/home/chenkuichen/app/jcv-podcast/podcast/'+r['path'])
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
            class Response:
                def __init__(self, value): self.value = value
                def __enter__(self): return self
                def __exit__(self, *_): pass
                def read(self): return self.value.encode()
            with patch.object(m, 'ROOT', root), patch.object(m.urllib.request, 'urlopen', side_effect=lambda request, timeout: Response(m.IDENTITY[request.full_url.split('/computeMetadata/v1/')[1]])):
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
            with patch.object(m, 'ROOT', root), patch.object(m.urllib.request, 'urlopen',
                    side_effect=lambda req, **kw: io.BytesIO(m.IDENTITY[req.full_url.split('/v1/')[1]].encode())):
                batch = m.read_source_batch({'anchors': anchors, 'rows': [{**row, 'offset': 0, 'length': len(raw)}]})
                self.assertEqual(base64.b64decode(batch['chunks'][0]['base64']), raw)
                self.assertTrue(m.read_source_batch({'anchors': anchors, 'rows': [row], 'verify_only': True})['verify_only'])
                registry_path.write_bytes(raw + b' ')
                with self.assertRaisesRegex(ValueError, 'SOURCE_CHANGED_DURING_READ: episode-registry.json'):
                    m.read_source_batch({'anchors': anchors, 'rows': [row], 'verify_only': True})
            registry_path.write_bytes(raw)
            # The final reconciliation reads through open_original(...).read(...), not
            # Path.read_bytes. Unchanged isolated data must pass; a real on-disk change
            # between the first read and that final read must be refused.
            native_open, registry_opens, drift_at = m.open_original, [], [None]
            def observed(source_root, path, mac_local):
                if Path(path) == source_root / 'episode-registry.json':
                    registry_opens.append(path)
                    if len(registry_opens) == drift_at[0]:
                        registry_path.write_bytes(raw + b' ')
                return native_open(source_root, path, mac_local)
            with patch.object(m, 'open_original', observed):
                self.assertEqual(self.collect(root)['files'][0]['sha256'], sha(raw))
            final_read = len(registry_opens)   # add() reads twice; the last open is the final reconciliation
            self.assertGreaterEqual(final_read, 3)
            registry_opens.clear(); drift_at[0] = final_read
            with patch.object(m, 'open_original', observed):
                with self.assertRaisesRegex(ValueError, '^REGISTRY_CHANGED_DURING_COLLECTION$'):
                    self.collect(root)
            self.assertEqual(len(registry_opens), final_read)
            registry_path.write_bytes(raw)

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


class MacFormalRootTest(unittest.TestCase):
    """TEST-ONLY layer: a tmp tree stands in for /Volumes/JCV-Projects. Injected: Darwin, host
    allowlist answer, the mount answer, diskutil's plist and the launcher's directory pin; the
    reviewed volume pin is rebound to the fixture's synthetic UUID. lstat/realpath/fstat/os.walk
    and `git rev-parse` all run for real. Single-account model: ownership_enabled=false is valid."""
    HOST = m.uuid.UUID(int=1)
    VOLUME = m.uuid.UUID(int=2)

    def tree(self, base):
        volume = base/'Volumes/JCV-Projects'; clone = volume/'runtime/jcv-podcast'; root = clone/'podcast'
        root.mkdir(parents=True)
        subprocess.run(['git', 'init', '-q', str(clone)], check=True, env={'PATH': '/usr/bin:/bin',
                       'GIT_CONFIG_GLOBAL': '/dev/null', 'GIT_CONFIG_NOSYSTEM': '1', 'HOME': str(base)})
        for p in (volume, volume/'runtime', clone, root): p.chmod(0o755)
        (root/'episode-registry.json').write_text('{}')
        return volume, clone, root

    def context(self, volume, clone, root, mounted=True, facts=None, pin=None, call=None, host_ok=True):
        native_mount, native_output = m.os.path.ismount, m.subprocess.check_output
        plist = {'MountPoint': str(volume), 'FilesystemType': 'apfs', 'GlobalPermissionsEnabled': False,
                 'VolumeUUID': str(self.VOLUME), **(facts or {})}
        def output(command, **kwargs):
            if command[0] == m.DISKUTIL:
                if plist.get('VolumeUUID') is None: raise subprocess.CalledProcessError(1, command)
                return __import__('plistlib').dumps(plist)
            return native_output(command, **kwargs)
        def host(home):
            if not host_ok: raise ValueError('DEVELOPMENT_HOST_REQUIRED: Mac IOPlatformUUID absent, unreadable or not listed')
            return self.HOST
        try: clone_pin = f'clone={clone.lstat().st_ino}' if pin is None else pin
        except OSError: clone_pin = 'clone=1'
        with patch.object(m, 'MAC_FORMAL_VOLUME', volume), patch.object(m, 'MAC_FORMAL_CLONE', clone), \
                patch.object(m, 'MAC_FORMAL_ROOT', root), patch.object(m.platform, 'system', lambda: 'Darwin'), \
                patch.object(m, 'MAC_FORMAL_VOLUME_UUID_SHA256', sha(self.VOLUME.bytes)), \
                patch.dict(m.os.environ, {m.DIRECTORY_PIN_ENV: clone_pin}), \
                patch.object(m, 'require_mac_host', host), \
                patch.object(m.subprocess, 'check_output', output), \
                patch.object(m.os.path, 'ismount', lambda p: (mounted and Path(p) == volume) or native_mount(p)), \
                patch.object(m.urllib.request, 'urlopen', side_effect=AssertionError('no cloud identity')):
            return (call or (lambda: m.source_context(True)))()

    def test_fixed_ssd_root_ha_volume_pin_and_no_override(self):
        self.assertEqual(m.MAC_FORMAL_ROOT, Path('/Volumes/JCV-Projects/runtime/jcv-podcast/podcast'))
        self.assertEqual(m.MAC_FORMAL_CLONE, m.MAC_FORMAL_ROOT.parent)
        authority = json.loads(Path('/Volumes/JCV-Projects/tools/briefs/jcv-podcast-migration-checkpoint-20261205/a-1210/r3/ha-volume-authority.json').read_text()) \
            if Path('/Volumes/JCV-Projects/tools/briefs').is_dir() else None
        self.assertEqual(m.MAC_FORMAL_VOLUME_UUID_SHA256, '583d8c30198c825e2d7a7c2be6e0a70f2add7c44495df5b09b4a0fb1268c5161')
        if authority:
            self.assertEqual(m.MAC_FORMAL_VOLUME_UUID_SHA256, authority['approved_volume_sha256_of_16_uuid_bytes'])
        source = (Path(__file__).parent/'lib/drive-session/formal-reader.py').read_text()
        self.assertNotIn("home / 'app/jcv-podcast/podcast'", source)
        self.assertNotIn('MAC_FORMAL_HOST_UUID_SHA256', source)

    def test_independent_clone_on_the_approved_volume_is_the_only_positive(self):
        with tempfile.TemporaryDirectory() as tmp:
            volume, clone, root = self.tree(Path(tmp).resolve())
            for ownership in (False, True):  # single-account model: either volume setting is valid
                identity, got = self.context(volume, clone, root, facts={'GlobalPermissionsEnabled': ownership})
                self.assertEqual(got, root)
                self.assertEqual(identity, {'kind': m.MAC_LOCAL, 'host_uuid_sha256': sha(self.HOST.bytes),
                                            'volume_uuid_sha256': sha(self.VOLUME.bytes), 'root': str(root)})

    def test_directory_pin_comes_from_the_launcher_and_must_match(self):
        with tempfile.TemporaryDirectory() as tmp:
            volume, clone, root = self.tree(Path(tmp).resolve())
            for pin, code in (('', 'FORMAL_MAC_DIRECTORY_PIN_MISSING'), ('clone=abc', 'FORMAL_MAC_DIRECTORY_PIN_MISSING'),
                              (f'clone={clone.lstat().st_ino + 1}', 'FORMAL_MAC_DIRECTORY_PIN_MISMATCH')):
                with self.subTest(pin), self.assertRaisesRegex(ValueError, '^' + code + '$'):
                    self.context(volume, clone, root, pin=pin)
            # A same-named replacement clone has another identity.
            clone.rename(clone.with_name('old-clone')); self.tree(Path(tmp).resolve())
            with self.assertRaisesRegex(ValueError, '^FORMAL_MAC_DIRECTORY_PIN_MISMATCH$'):
                self.context(volume, clone, root, pin=f'clone={clone.with_name("old-clone").lstat().st_ino}')

    def test_negative_matrix(self):
        shutil = __import__('shutil')
        def case(label, mutate, code, **kw):
            with self.subTest(label), tempfile.TemporaryDirectory() as tmp:
                base = Path(tmp).resolve(); volume, clone, root = self.tree(base)
                mutate(base, volume, clone, root)
                try:
                    with self.assertRaisesRegex(ValueError, '^' + code + '$'):
                        self.context(volume, clone, root, **kw)
                finally:
                    for p in (volume, volume/'runtime', clone):
                        if p.exists() and not p.is_symlink(): p.chmod(0o755)
        none = lambda *a: None
        case('volume not mounted', none, 'FORMAL_MAC_VOLUME_NOT_MOUNTED', mounted=False)
        case('volume mount point missing', lambda b, v, c, r: shutil.rmtree(v), 'FORMAL_MAC_VOLUME_NOT_MOUNTED')
        case('diskutil unreadable', none, 'FORMAL_MAC_VOLUME_IDENTITY_UNREADABLE', facts={'VolumeUUID': None})
        case('other mount point', none, 'FORMAL_MAC_VOLUME_MISMATCH', facts={'MountPoint': '/Volumes/Other'})
        case('not apfs', none, 'FORMAL_MAC_VOLUME_MISMATCH', facts={'FilesystemType': 'msdos'})
        case('host not allowlisted', none, 'DEVELOPMENT_HOST_REQUIRED: .*', host_ok=False)
        case('wrong volume uuid', none, 'FORMAL_MAC_VOLUME_MISMATCH', facts={'VolumeUUID': str(m.uuid.UUID(int=3))})
        case('runtime missing', lambda b, v, c, r: shutil.rmtree(c), 'FORMAL_MAC_ROOT_MISSING')
        def linked(b, v, c, r):
            real = v/'runtime/real'; c.rename(real); c.symlink_to(real)
        case('symlinked clone', linked, 'FORMAL_MAC_ROOT_UNSAFE')
        def linked_volume(b, v, c, r):
            real = b/'other-volume'; v.rename(real); v.symlink_to(real)
        case('symlinked volume', linked_volume, 'FORMAL_MAC_VOLUME_NOT_MOUNTED')
        case('world-writable runtime', lambda b, v, c, r: (v/'runtime').chmod(0o777), 'FORMAL_MAC_ROOT_UNSAFE')
        case('group-writable clone', lambda b, v, c, r: c.chmod(0o775), 'FORMAL_MAC_ROOT_UNSAFE')
        case('runtime unreadable', lambda b, v, c, r: (v/'runtime').chmod(0o000), 'FORMAL_MAC_ROOT_UNREADABLE')
        case('root is a file', lambda b, v, c, r: (shutil.rmtree(r), r.write_text('x')), 'FORMAL_MAC_ROOT_UNSAFE')
        case('no .git', lambda b, v, c, r: shutil.rmtree(c/'.git'), 'FORMAL_MAC_CLONE_NOT_INDEPENDENT')
        def gitfile(b, v, c, r):
            shutil.rmtree(c/'.git'); (c/'.git').write_text('gitdir: /Volumes/JCV-Projects/app/jcv-podcast/.git/worktrees/x\n')
        case('worktree gitfile', gitfile, 'FORMAL_MAC_CLONE_NOT_INDEPENDENT')
        def gitlink(b, v, c, r):
            dev = b/'dev.git'; (c/'.git').rename(dev); (c/'.git').symlink_to(dev)
        case('.git symlink to dev', gitlink, 'FORMAL_MAC_CLONE_NOT_INDEPENDENT')
        def objects_link(b, v, c, r):
            shared = b/'shared-objects'; (c/'.git/objects').rename(shared); (c/'.git/objects').symlink_to(shared)
        case('objects symlink', objects_link, 'FORMAL_MAC_CLONE_NOT_INDEPENDENT')
        def objects_inner_link(b, v, c, r):
            (c/'.git/objects/pack').mkdir(exist_ok=True); (b/'foreign.pack').write_bytes(b'x')
            (c/'.git/objects/pack/pack-x.pack').symlink_to(b/'foreign.pack')
        case('symlink below the object store', objects_inner_link, 'FORMAL_MAC_CLONE_NOT_INDEPENDENT')
        def objects_fifo(b, v, c, r):
            os.mkfifo(c/'.git/objects/ab')
        case('special file below the object store', objects_fifo, 'FORMAL_MAC_CLONE_NOT_INDEPENDENT')
        case('commondir', lambda b, v, c, r: (c/'.git/commondir').write_text('../dev\n'), 'FORMAL_MAC_CLONE_NOT_INDEPENDENT')
        case('alternates', lambda b, v, c, r: (c/'.git/objects/info/alternates').write_text('/elsewhere/objects\n'), 'FORMAL_MAC_CLONE_NOT_INDEPENDENT')
        case('linked worktrees (dev checkout shape)', lambda b, v, c, r: (c/'.git/worktrees/wt-x').mkdir(parents=True), 'FORMAL_MAC_CLONE_NOT_INDEPENDENT')
        def foreign_worktree(b, v, c, r):
            other = b/'elsewhere'; other.mkdir()
            subprocess.run(['git', '--git-dir', str(c/'.git'), 'config', 'core.worktree', str(other)], check=True,
                           env={'PATH': '/usr/bin:/bin', 'GIT_CONFIG_GLOBAL': '/dev/null', 'GIT_CONFIG_NOSYSTEM': '1'})
        case('git resolves top-level elsewhere', foreign_worktree, 'FORMAL_MAC_CLONE_NOT_INDEPENDENT')

    def test_owner_mismatch_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            volume, clone, root = self.tree(Path(tmp).resolve())
            with patch.object(m.os, 'getuid', lambda: m.os.geteuid() + 4242), \
                    patch.object(m.pwd, 'getpwuid', lambda uid: type('P', (), {'pw_dir': tmp})()):
                with self.assertRaisesRegex(ValueError, '^FORMAL_MAC_ROOT_UNSAFE$'):
                    self.context(volume, clone, root)

    def test_opened_directories_and_files_stay_on_the_verified_volume(self):
        with tempfile.TemporaryDirectory() as tmp:
            volume, clone, root = self.tree(Path(tmp).resolve())
            def opened():
                identity, got = m.source_context(True)
                with m.open_original(got, got/'episode-registry.json', True) as source:
                    self.assertEqual(source.read(), b'{}')
                device, inode = m._MAC_VERIFIED_DEVICE, m._MAC_VERIFIED_CLONE_INODE
                m._MAC_VERIFIED_DEVICE = device + 1  # as if a nested volume appeared
                with self.assertRaisesRegex(ValueError, '^FORMAL_MAC_VOLUME_MISMATCH$'):
                    m.open_original(got, got/'episode-registry.json', True)
                m._MAC_VERIFIED_DEVICE, m._MAC_VERIFIED_CLONE_INODE = device, inode + 1  # clone swapped after verify
                with self.assertRaisesRegex(ValueError, '^FORMAL_MAC_DIRECTORY_PIN_MISMATCH$'):
                    m.open_original(got, got/'episode-registry.json', True)
                m._MAC_VERIFIED_DEVICE = None
                with self.assertRaisesRegex(ValueError, '^FORMAL_MAC_ROOT_NOT_VERIFIED$'):
                    m.open_original(got, got/'episode-registry.json', True)
            self.context(volume, clone, root, call=opened)

    def test_mac_final_reconciliation_keeps_its_own_code(self):
        with tempfile.TemporaryDirectory() as tmp:
            volume, clone, root = self.tree(Path(tmp).resolve())
            ReaderTest.materials_tree(self, root)
            registry = root/'episode-registry.json'; raw = registry.read_bytes()
            native_open, opens, drift_at = m.open_original, [], [None]
            def observed(source_root, path, mac_local):
                if Path(path) == source_root/'episode-registry.json':
                    opens.append(path)
                    if len(opens) == drift_at[0]: registry.write_bytes(raw + b' ')
                return native_open(source_root, path, mac_local)
            request = {'episode': 'auto', 'air_date': '2026-10-30', 'slot': 'fri', 'require_active': True}
            with patch.object(m, 'open_original', observed):
                self.context(volume, clone, root, call=lambda: m.collect(request, mac_local=True))
                drift_at[0] = len(opens); opens.clear()
                with self.assertRaisesRegex(ValueError, '^SOURCE_CHANGED_DURING_READ: episode-registry.json$'):
                    self.context(volume, clone, root, call=lambda: m.collect(request, mac_local=True))

    def test_outputs_inside_a_formal_clone_are_refused_before_any_write(self):
        with tempfile.TemporaryDirectory() as tmp:
            volume, clone, root = self.tree(Path(tmp).resolve())
            home = Path(tmp).resolve()/'home'
            with patch.object(m, 'MAC_FORMAL_CLONE', clone), \
                    patch.object(m.pwd, 'getpwuid', lambda uid: type('P', (), {'pw_dir': str(home)})()):
                for target in (clone/'runs', root/'x/y', home/'app/jcv-podcast/podcast/runs', clone):
                    with self.subTest(str(target)), self.assertRaisesRegex(ValueError, '^FORMAL_OUTPUT_INSIDE_RUNTIME$'):
                        m.require_output_outside_formal(target)
                self.assertFalse((clone/'runs').exists())
                self.assertEqual(m.require_output_outside_formal(Path(tmp)/'state/runs'), Path(tmp).resolve()/'state/runs')

    def test_linux_branch_still_requires_cloud_identity(self):
        with patch.object(m.urllib.request, 'urlopen', side_effect=OSError('no network in test')):
            with self.assertRaises(OSError):
                m.source_context(False)
        with patch.object(m.platform, 'system', lambda: 'Linux'):
            with self.assertRaisesRegex(ValueError, '^FORMAL_MAC_ONLY$'):
                m.source_context(True)


class FeedCapacityTest(unittest.TestCase):
    """JP-40: per-run research capacity 256 MiB; stop reasons carry the code and the MiB."""
    MiB = 1024 * 1024
    collect = ReaderTest.collect
    materials_tree = ReaderTest.materials_tree

    def test_limits_are_256_research_96_card_32_per_file_800_files(self):
        self.assertEqual((m.MAX_TOTAL, m.MAX_CARD_TOTAL, m.MAX_FILE, m.MAX_CARD_FILE, m.MAX_FILES),
                         (256 * self.MiB, 96 * self.MiB, 32 * self.MiB, 32 * self.MiB, 800))

    def test_research_total_limit_minus_one_equal_pass_plus_one_stops_with_mib(self):
        # MiB-scale fixture against a limit set at the required original's running total:
        # the same comparison the 256 MiB constant uses.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); put = self.materials_tree(root)
            big = b'x' * (3 * self.MiB // 2)
            put('ep68/editorial-intake-sources/a.json', big)
            put('ep68/cowork/brief.research.json', json.dumps({'required_inputs': [
                {'path': 'ep68/editorial-intake-sources/a.json', 'bytes': len(big), 'sha256': sha(big)}]}).encode())
            snapshot = self.collect(root)
            paths = [r['path'] for r in snapshot['files']]
            index = paths.index('ep68/editorial-intake-sources/a.json')
            usage = sum(r['bytes'] for r in snapshot['files'][:index + 1])
            for limit in (usage + 1, usage):   # one below the limit, exactly at it
                with patch.object(m, 'MAX_TOTAL', limit):
                    self.assertIn('ep68/editorial-intake-sources/a.json', [r['path'] for r in self.collect(root)['files']])
            up = lambda value: f'{-(-value * 10 // self.MiB) / 10:.1f}'
            with patch.object(m, 'MAX_TOTAL', usage - 1), self.assertRaisesRegex(   # one over
                    ValueError, '^' + re.escape(f'SOURCE_CAPACITY_EXCEEDED: ep68/editorial-intake-sources/a.json '
                                                f'({up(usage)}/{up(usage - 1)} MiB)') + '$'):
                self.collect(root)
            with patch.object(m, 'MAX_TOTAL', self.MiB), self.assertRaisesRegex(
                    ValueError, r'^SOURCE_CAPACITY_EXCEEDED: ep68/editorial-intake-sources/a\.json \(1\.[5-9]/1\.0 MiB\)$'):
                self.collect(root)

    def test_per_file_and_file_count_stops_name_their_limit(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); put = self.materials_tree(root)
            raw = b'y' * (self.MiB + 1)
            put('ep68/editorial-intake-sources/a.json', raw)
            put('ep68/cowork/brief.research.json', json.dumps({'required_inputs': [
                {'path': 'ep68/editorial-intake-sources/a.json', 'bytes': len(raw), 'sha256': sha(raw)}]}).encode())
            with patch.object(m, 'MAX_FILE', self.MiB), self.assertRaisesRegex(
                    ValueError, r'^SOURCE_CAPACITY_EXCEEDED: ep68/editorial-intake-sources/a\.json \(1\.1/1\.0 MiB per file\)$'):
                self.collect(root)
            with patch.object(m, 'MAX_FILES', 2), self.assertRaisesRegex(
                    ValueError, r'^SOURCE_CAPACITY_EXCEEDED: ep68/editorial-intake-sources/a\.json \(files 3/2; [0-9]+\.[0-9]/256\.0 MiB\)$'):
                self.collect(root)

    def test_reason_with_mib_leaves_the_local_reader_intact(self):
        for label, target, reason in [
                ('plan', 'collect', 'SOURCE_CAPACITY_EXCEEDED: ep66/published-calls.json (300.1/256.0 MiB)'),
                ('batch-1', 'read_source_batch', 'SOURCE_CAPACITY_EXCEEDED: batch total (352.1/352.0 MiB)')]:
            with patch.object(m, target, side_effect=ValueError(reason)):
                result = m.mac_stage(label, {'require_active': True})
            self.assertEqual(result['error']['reason'], reason)

    def test_batch_backstop_at_352_mib_uses_the_capacity_code(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); put = self.materials_tree(root)
            put('ep68/cowork/brief.research.json', b'{}')
            anchors = [{'path': p, 'bytes': (root/p).stat().st_size, 'sha256': sha((root/p).read_bytes())}
                       for p in ('episode-registry.json', 'ep68/cowork/brief.research.json')]
            rows = [{'path': f'ep68/r{i}.json', 'bytes': 32 * self.MiB, 'sha256': 'a' * 64} for i in range(11)]
            with patch.object(m, 'ROOT', root), patch.object(m.urllib.request, 'urlopen', side_effect=lambda request, timeout: io.BytesIO(
                    m.IDENTITY[request.full_url.split('/computeMetadata/v1/')[1]].encode())):
                rows.append({'path': 'ep68/one-more.json', 'bytes': 1, 'sha256': 'b' * 64})
                with self.assertRaisesRegex(ValueError, r'^SOURCE_CAPACITY_EXCEEDED: batch total \(352\.1/352\.0 MiB\)$'):
                    m.read_source_batch({'anchors': anchors, 'rows': rows, 'verify_only': True})
                # At exactly 352 MiB the total passes and the next pinned check runs as before.
                with self.assertRaisesRegex(ValueError, '^SOURCE_REQUIRED_MISSING: ep68/r0.json$'):
                    m.read_source_batch({'anchors': anchors, 'rows': rows[:-1], 'verify_only': True})

    def published_calls_fixture(self, root):
        put = self.materials_tree(root)
        calls = json.dumps({'episode': 'ep66', 'source': 'owner-ruled-card', 'verdict_source': 'recorded',
                            'pad': 'p' * 4000}).encode()
        put('ep66/published-calls.json', calls)
        put('ep66/frozen-calls.json', b'{"frozen":true}')
        return put, calls

    def test_present_published_calls_over_capacity_stops_instead_of_reading_empty(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); put, calls = self.published_calls_fixture(root)
            snapshot = self.collect(root)
            paths = [r['path'] for r in snapshot['files']]
            self.assertIn('ep66/published-calls.json', paths)
            self.assertNotIn('ep66/frozen-calls.json', paths)   # owner-ruled: frozen calls not needed
            before = sum(r['bytes'] for r in snapshot['files'][:paths.index('ep66/published-calls.json')])
            for limit in (before + len(calls) + 1, before + len(calls)):
                with patch.object(m, 'MAX_TOTAL', limit):
                    self.assertIn('ep66/published-calls.json', [r['path'] for r in self.collect(root)['files']])
            with patch.object(m, 'MAX_TOTAL', before + len(calls) - 1), self.assertRaisesRegex(
                    ValueError, r'^SOURCE_CAPACITY_EXCEEDED: ep66/published-calls\.json \([0-9.]+/[0-9.]+ MiB\)$'):
                self.collect(root)
            with patch.object(m, 'MAX_FILE', len(calls) - 1), self.assertRaisesRegex(
                    ValueError, r'^SOURCE_CAPACITY_EXCEEDED: ep66/published-calls\.json \([0-9.]+/[0-9.]+ MiB per file\)$'):
                self.collect(root)

    def test_absent_published_calls_keeps_the_previous_optional_behavior(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); put, _ = self.published_calls_fixture(root)
            (root/'ep66/published-calls.json').unlink()
            snapshot = self.collect(root)
            self.assertIn('ep66/published-calls.json:missing', snapshot['gaps'])
            # Read as {} exactly as before: the frozen-call fallbacks are collected.
            self.assertIn('ep66/frozen-calls.json', [r['path'] for r in snapshot['files']])
            self.assertIn('ep66/forecast-contracts.json:missing', snapshot['gaps'])

    def test_corrupt_or_linked_published_calls_keep_the_previous_behavior(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); put, calls = self.published_calls_fixture(root)
            put('ep66/published-calls.json', b'{not json')
            with self.assertRaises(json.JSONDecodeError):
                self.collect(root)
            (root/'ep66/published-calls.json').unlink()
            put('elsewhere/published-calls.json', calls)
            (root/'ep66/published-calls.json').symlink_to(root/'elsewhere/published-calls.json')
            snapshot = self.collect(root)   # a link stays a gap and is read as {}, as before
            self.assertIn('ep66/published-calls.json:symlink', snapshot['gaps'])
            self.assertIn('ep66/frozen-calls.json', [r['path'] for r in snapshot['files']])

    def test_previous_friday_key_outside_the_root_is_refused_before_any_lookup(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'podcast'; root.mkdir(); put = self.materials_tree(root)
            registry = json.loads((root/'episode-registry.json').read_bytes())
            registry['episodes'] = {k: v for k, v in registry['episodes'].items() if k == 'ep68'}
            # in_production reaches the published-calls lookup (round 1's exists() probed the outside path here).
            registry['episodes']['../outside'] = {'episode': 66, 'air_date': '2026-10-23', 'slot_type': 'fri', 'status': 'in_production'}
            put('episode-registry.json', json.dumps(registry).encode())
            (Path(tmp)/'outside').mkdir(); (Path(tmp)/'outside/published-calls.json').write_bytes(b'{}')
            looked = []
            def spy(name):
                original = getattr(Path, name)
                def wrapper(path, *args, **kwargs):
                    looked.append(str(path)); return original(path, *args, **kwargs)
                return patch.object(Path, name, wrapper)
            with spy('exists'), spy('is_symlink'), spy('is_file'), spy('stat'), spy('lstat'), \
                    self.assertRaisesRegex(ValueError, '^SOURCE_PATH_ESCAPE$'):
                self.collect(root)
            self.assertEqual([p for p in looked if 'outside' in p], [])


class PdfCapacityDeferralTest(unittest.TestCase):
    """JP-79: PDFs collect last and degrade only capacity overflow to gaps."""
    MiB = 1024 * 1024
    collect = ReaderTest.collect
    materials_tree = ReaderTest.materials_tree

    def pin(self, root, rel):
        raw = (root / rel).read_bytes()
        return {'path': rel, 'bytes': len(raw), 'sha256': sha(raw)}

    def episode_tree(self, root, slot):
        if slot == 'fri':
            put = self.materials_tree(root)
            return put, 'ep68', {'episode': 'auto', 'air_date': '2026-10-30', 'slot': 'fri'}
        def put(rel, raw):
            p = root / rel; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(raw)
        put('episode-registry.json', json.dumps({'active_episode': 'ep69', 'episodes': {
            'ep69': {'episode': 69, 'air_date': '2026-11-04', 'slot_type': 'wed', 'status': 'in_production'},
            'ep67': {'episode': 67, 'air_date': '2026-10-28', 'slot_type': 'wed', 'status': 'published'}}}).encode())
        return put, 'ep69', {'episode': 'ep69', 'air_date': '2026-11-04', 'slot': 'wed'}

    def research_bytes(self, snapshot):
        card_paths = set(snapshot['card_plan_paths'])
        return sum(r['bytes'] for r in snapshot['files'] if r['path'] not in card_paths)

    def test_over_capacity_pdfs_degrade_to_gaps_while_keeping_brief_and_fitting_pdfs_wed_and_fri(self):
        for slot in ('wed', 'fri'):
            with self.subTest(slot=slot), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); put, ep, request = self.episode_tree(root, slot)
                put(f'{ep}/editorial-intake-sources/notes.json', b'{"notes":"kept"}')
                put('data/raw/doc-a.pdf', b'%PDF-a' + b'a' * 394)
                put('data/raw/doc-b.pdf', b'%PDF-b' + b'b' * 1394)
                put('data/raw/doc-follow.pdf', b'%PDF-f' + b'f' * 1194)
                put(f'{ep}/editorial-intake-sources/glob-only.pdf', b'%PDF-g' + b'g' * 1094)
                brief = {
                    'episode': ep, 'air_date': request['air_date'], 'slot_type': slot, 'phase': 'research',
                    'required_inputs': [
                        self.pin(root, f'{ep}/editorial-intake-sources/notes.json'),
                        self.pin(root, 'data/raw/doc-a.pdf'),
                        self.pin(root, 'data/raw/doc-b.pdf'),
                    ],
                    'supporting': [{'path': 'data/raw/doc-follow.pdf'}],
                }
                put(f'{ep}/cowork/brief.research.json', json.dumps(brief).encode())
                non_pdf_paths = {'episode-registry.json', f'{ep}/cowork/brief.research.json',
                                 f'{ep}/editorial-intake-sources/notes.json'}
                non_pdf_bytes = sum((root / rel).stat().st_size for rel in non_pdf_paths)
                doc_a_bytes = (root / 'data/raw/doc-a.pdf').stat().st_size
                with patch.object(m, 'MAX_TOTAL', non_pdf_bytes + doc_a_bytes):
                    snapshot = self.collect(root, request)
                files_by_path = {r['path']: r for r in snapshot['files']}
                self.assertIn(f'{ep}/cowork/brief.research.json', files_by_path)
                self.assertIn(f'{ep}/editorial-intake-sources/notes.json', files_by_path)
                self.assertIn('data/raw/doc-a.pdf', files_by_path)
                kept = files_by_path['data/raw/doc-a.pdf']
                raw_a = (root / 'data/raw/doc-a.pdf').read_bytes()
                self.assertEqual((kept['bytes'], kept['sha256'], base64.b64decode(kept['base64'])),
                                 (len(raw_a), sha(raw_a), raw_a))
                self.assertEqual(kept['readback']['sha256'], sha(raw_a))
                skipped = {'data/raw/doc-b.pdf', 'data/raw/doc-follow.pdf', f'{ep}/editorial-intake-sources/glob-only.pdf'}
                for rel in skipped:
                    self.assertNotIn(rel, files_by_path)
                    self.assertEqual(snapshot['gaps'].count(f'{rel}:capacity'), 1)
                gapped_paths = {gap.split(':', 1)[0] for gap in snapshot['gaps']}
                self.assertFalse(gapped_paths & set(files_by_path))
                self.assertEqual(m.transport_plan(snapshot)['transport']['max_total_bytes'],
                                 m.MAX_TOTAL + m.MAX_CARD_TOTAL)

                # Single-file limit on PDF degrades to capacity gap too.
                with patch.object(m, 'MAX_FILE', 900):
                    per_file = self.collect(root, request)
                per_file_paths = {r['path'] for r in per_file['files']}
                self.assertIn('data/raw/doc-a.pdf', per_file_paths)
                for rel in skipped:
                    self.assertNotIn(rel, per_file_paths)
                    self.assertIn(f'{rel}:capacity', per_file['gaps'])

                # MAX_FILES reached before deferred PDFs degrades them to capacity gaps.
                with patch.object(m, 'MAX_FILES', len(non_pdf_paths) + 1):
                    capped_count = self.collect(root, request)
                count_paths = {r['path'] for r in capped_count['files']}
                self.assertIn('data/raw/doc-a.pdf', count_paths)
                for rel in skipped:
                    self.assertNotIn(rel, count_paths)
                    self.assertIn(f'{rel}:capacity', capped_count['gaps'])

    def test_smaller_pdf_after_oversized_pdf_still_fits_in_brief_order(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); put, ep, request = self.episode_tree(root, 'wed')
            put(f'{ep}/editorial-intake-sources/notes.json', b'{"ok":true}')
            put('data/raw/doc-first.pdf', b'%PDF-1' + b'1' * 114)
            put('data/raw/doc-big.pdf', b'%PDF-2' + b'2' * 894)
            put('data/raw/doc-small.pdf', b'%PDF-3' + b'3' * 114)
            brief = {
                'episode': ep, 'air_date': request['air_date'], 'slot_type': 'wed', 'phase': 'research',
                'required_inputs': [
                    self.pin(root, f'{ep}/editorial-intake-sources/notes.json'),
                    self.pin(root, 'data/raw/doc-first.pdf'),
                    self.pin(root, 'data/raw/doc-big.pdf'),
                    self.pin(root, 'data/raw/doc-small.pdf'),
                ],
            }
            put(f'{ep}/cowork/brief.research.json', json.dumps(brief).encode())
            full = self.collect(root, request)
            pdfs = {'data/raw/doc-first.pdf', 'data/raw/doc-big.pdf', 'data/raw/doc-small.pdf'}
            non_pdf_bytes = sum(r['bytes'] for r in full['files']
                                if r['path'] not in set(full['card_plan_paths']) and r['path'] not in pdfs)
            with patch.object(m, 'MAX_TOTAL', non_pdf_bytes + 240):
                snapshot = self.collect(root, request)
            paths = [r['path'] for r in snapshot['files']]
            self.assertIn('data/raw/doc-first.pdf', paths)
            self.assertIn('data/raw/doc-small.pdf', paths)
            self.assertNotIn('data/raw/doc-big.pdf', paths)
            self.assertLess(paths.index('data/raw/doc-first.pdf'), paths.index('data/raw/doc-small.pdf'))
            self.assertIn('data/raw/doc-big.pdf:capacity', snapshot['gaps'])
            self.assertNotIn('data/raw/doc-first.pdf:capacity', snapshot['gaps'])
            self.assertNotIn('data/raw/doc-small.pdf:capacity', snapshot['gaps'])

    def test_pdf_integrity_symlink_uppercase_escape_and_missing_keep_existing_rules(self):
        # SHA mismatch and byte-size mismatch stop both under and over capacity.
        for over_cap in (False, True):
            for fault in ('sha', 'bytes'):
                with self.subTest(over_cap=over_cap, fault=fault), tempfile.TemporaryDirectory() as tmp:
                    root = Path(tmp); put, ep, request = self.episode_tree(root, 'wed')
                    put('data/raw/doc-check.pdf', b'%PDF-check' + b'x' * 1200)
                    ref = self.pin(root, 'data/raw/doc-check.pdf')
                    if fault == 'sha':
                        ref['sha256'] = '0' * 64
                    else:
                        ref['bytes'] += 1
                    brief = {'required_inputs': [ref]}
                    put(f'{ep}/cowork/brief.research.json', json.dumps(brief).encode())
                    # Keep brief/registry inside budget even in over_cap case by using MAX_FILE for the PDF.
                    patcher = patch.object(m, 'MAX_FILE', 900) if over_cap else patch.object(m, 'MAX_TOTAL', m.MAX_TOTAL)
                    with patcher, self.assertRaisesRegex(ValueError, r'^SOURCE_REFERENCE_BINDING_MISMATCH: data/raw/doc-check\.pdf$'):
                        self.collect(root, request)

        # Duplicate required_inputs entry for an over-capacity PDF with mismatched pin stops too.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); put, ep, request = self.episode_tree(root, 'wed')
            put('data/raw/doc-dup.pdf', b'%PDF-dup' + b'x' * 1200)
            good = self.pin(root, 'data/raw/doc-dup.pdf')
            bad = {**good, 'sha256': 'f' * 64}
            put(f'{ep}/cowork/brief.research.json', json.dumps({'required_inputs': [good, bad]}).encode())
            with patch.object(m, 'MAX_FILE', 900), self.assertRaisesRegex(ValueError, r'^SOURCE_REFERENCE_BINDING_MISMATCH: data/raw/doc-dup\.pdf$'):
                self.collect(root, request)

        # Symlink PDF (valid target, broken target, symlinked parent) stops under and over capacity.
        for over_cap in (False, True):
            for kind in ('target', 'broken', 'parent'):
                with self.subTest(over_cap=over_cap, kind=kind), tempfile.TemporaryDirectory() as tmp:
                    root = Path(tmp); put, ep, request = self.episode_tree(root, 'wed')
                    rel = 'data/raw/doc-link.pdf'
                    payload = b'%PDF-real' + b'y' * 1200
                    target = root / 'elsewhere/real.pdf'
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(payload)
                    if kind == 'target':
                        (root / rel).parent.mkdir(parents=True, exist_ok=True)
                        (root / rel).symlink_to(target)
                    elif kind == 'broken':
                        (root / rel).parent.mkdir(parents=True, exist_ok=True)
                        (root / rel).symlink_to(root / 'elsewhere/missing.pdf')
                    else:
                        (root / 'data').mkdir(parents=True, exist_ok=True)
                        (root / 'data/raw').symlink_to(target.parent)
                        (root / 'elsewhere/doc-link.pdf').write_bytes(payload)
                    ref = {'path': rel, 'bytes': len(payload), 'sha256': sha(payload)}
                    put(f'{ep}/cowork/brief.research.json', json.dumps({'required_inputs': [ref]}).encode())
                    patcher = patch.object(m, 'MAX_FILE', 900) if over_cap else patch.object(m, 'MAX_TOTAL', m.MAX_TOTAL)
                    with patcher, self.assertRaisesRegex(ValueError, r'^SOURCE_REQUIRED_SYMLINK: data/raw/doc-link\.pdf$'):
                        self.collect(root, request)

        # Uppercase .PDF is NOT treated as .pdf: stops with SOURCE_CAPACITY_EXCEEDED (non-mac)
        # and SOURCE_PATH_ESCAPE (mac_local).
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); put, ep, request = self.episode_tree(root, 'wed')
            put('data/raw/doc-upper.PDF', b'%PDF-up' + b'u' * 1200)
            put(f'{ep}/cowork/brief.research.json', json.dumps({'required_inputs': [self.pin(root, 'data/raw/doc-upper.PDF')]}).encode())
            with patch.object(m, 'MAX_FILE', 900), self.assertRaisesRegex(ValueError, r'^SOURCE_CAPACITY_EXCEEDED: data/raw/doc-upper\.PDF'):
                self.collect(root, request)
        with tempfile.TemporaryDirectory() as tmp:
            helper = MacFormalRootTest()
            volume, clone, root = helper.tree(Path(tmp).resolve())
            put = self.materials_tree(root)
            put('data/raw/doc-upper.PDF', b'%PDF-up')
            put('ep68/cowork/brief.research.json', json.dumps({'required_inputs': [self.pin(root, 'data/raw/doc-upper.PDF')]}).encode())
            request = {'episode': 'auto', 'air_date': '2026-10-30', 'slot': 'fri', 'require_active': True}
            with self.assertRaisesRegex(ValueError, '^SOURCE_PATH_ESCAPE$'):
                helper.context(volume, clone, root, call=lambda: m.collect(request, mac_local=True))

        # Path escape PDFs are refused before any outside filesystem lookup.
        for bad in ('ep68/../../outside.pdf', '/etc/outside.pdf', 'ep68\\bad.pdf', 'ep68//bad.pdf'):
            with self.subTest(bad=bad), tempfile.TemporaryDirectory() as tmp:
                base = Path(tmp)
                root = base / 'podcast'; root.mkdir()
                put, ep, request = self.episode_tree(root, 'fri')
                (base / 'outside.pdf').write_bytes(b'%PDF-out')
                put(f'{ep}/cowork/brief.research.json', json.dumps({'required_inputs': [{'path': bad, 'bytes': 8, 'sha256': 'a' * 64}]}).encode())
                looked = []
                def spy(name):
                    original = getattr(Path, name)
                    def wrapper(path, *args, **kwargs):
                        looked.append(str(path)); return original(path, *args, **kwargs)
                    return patch.object(Path, name, wrapper)
                with spy('exists'), spy('is_symlink'), spy('is_file'), spy('stat'), spy('lstat'), \
                        self.assertRaisesRegex(ValueError, '^SOURCE_PATH_ESCAPE$'):
                    self.collect(root, request)
                self.assertEqual([p for p in looked if 'outside.pdf' in p], [])

        # Missing PDF in required_inputs stays a :missing gap; directory at PDF path stops.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); put, ep, request = self.episode_tree(root, 'wed')
            put(f'{ep}/cowork/brief.research.json', json.dumps({'required_inputs': [
                {'path': 'data/raw/missing.pdf', 'bytes': 1, 'sha256': 'a' * 64}]}).encode())
            snapshot = self.collect(root, request)
            self.assertIn('data/raw/missing.pdf:missing', snapshot['gaps'])
            (root / 'data/raw/dir.pdf').mkdir(parents=True)
            put(f'{ep}/cowork/brief.research.json', json.dumps({'required_inputs': [
                {'path': 'data/raw/dir.pdf', 'bytes': 1, 'sha256': 'a' * 64}]}).encode())
            with self.assertRaisesRegex(ValueError, r'^SOURCE_REQUIRED_MISSING: data/raw/dir\.pdf$'):
                self.collect(root, request)

    def test_non_pdf_required_input_over_capacity_still_stops_and_limits_unchanged(self):
        self.assertEqual((m.MAX_TOTAL, m.MAX_CARD_TOTAL, m.MAX_FILE, m.MAX_CARD_FILE, m.MAX_FILES),
                         (256 * self.MiB, 96 * self.MiB, 32 * self.MiB, 32 * self.MiB, 800))
        for rel, body in (('ep69/editorial-intake-sources/big.json', b'{"p":"' + b'x' * 800 + b'"}'),
                          ('ep69/editorial-intake-sources/big.md', b'm' * 800)):
            with self.subTest(rel=rel), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); put, ep, request = self.episode_tree(root, 'wed')
                put(rel, body)
                put(f'{ep}/cowork/brief.research.json', json.dumps({'required_inputs': [self.pin(root, rel)]}).encode())
                full = self.collect(root, request)
                used = self.research_bytes(full)
                with patch.object(m, 'MAX_TOTAL', used - 1), \
                        self.assertRaisesRegex(ValueError, '^SOURCE_CAPACITY_EXCEEDED: ' + re.escape(rel) + r' \([0-9.]+/[0-9.]+ MiB\)$'):
                    self.collect(root, request)

    def test_deferred_pdfs_never_crowd_out_friday_published_calls(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); put, ep, request = self.episode_tree(root, 'fri')
            calls = json.dumps({'episode': 'ep66', 'source': 'owner-ruled-card', 'verdict_source': 'recorded',
                                'pad': 'p' * 300}).encode()
            put('ep66/published-calls.json', calls)
            put('ep66/frozen-calls.json', b'{"frozen":true}')
            put('data/raw/doc-large-req.pdf', b'%PDF-lr' + b'r' * 900)
            put('data/raw/doc-small-req.pdf', b'%PDF-sr' + b's' * 120)
            put('data/raw/doc-large-follow.pdf', b'%PDF-lf' + b'f' * 700)
            put(f'{ep}/editorial-intake-sources/doc-large-glob.pdf', b'%PDF-lg' + b'g' * 650)
            brief = {
                'episode': ep, 'air_date': request['air_date'], 'slot_type': 'fri', 'phase': 'research',
                'required_inputs': [
                    self.pin(root, 'data/raw/doc-large-req.pdf'),
                    self.pin(root, 'data/raw/doc-small-req.pdf'),
                ],
                'supporting': [{'path': 'data/raw/doc-large-follow.pdf'}],
            }
            put(f'{ep}/cowork/brief.research.json', json.dumps(brief).encode())
            pdfs = {'data/raw/doc-large-req.pdf', 'data/raw/doc-small-req.pdf',
                    'data/raw/doc-large-follow.pdf', f'{ep}/editorial-intake-sources/doc-large-glob.pdf'}
            non_pdf_paths = {'episode-registry.json', f'{ep}/cowork/brief.research.json', 'ep66/published-calls.json'}
            non_pdf_bytes = sum((root / rel).stat().st_size for rel in non_pdf_paths)
            small_bytes = (root / 'data/raw/doc-small-req.pdf').stat().st_size
            with patch.object(m, 'MAX_TOTAL', non_pdf_bytes + small_bytes):
                snapshot = self.collect(root, request)
            paths = [r['path'] for r in snapshot['files']]
            self.assertIn('ep66/published-calls.json', paths)
            self.assertIn('data/raw/doc-small-req.pdf', paths)
            self.assertLess(paths.index('ep66/published-calls.json'), paths.index('data/raw/doc-small-req.pdf'))
            self.assertNotIn('ep66/frozen-calls.json', paths)
            for rel in pdfs - {'data/raw/doc-small-req.pdf'}:
                self.assertNotIn(rel, paths)
                self.assertIn(f'{rel}:capacity', snapshot['gaps'])
            # When non-PDFs alone leave no room for published-calls.json, it still stops.
            with patch.object(m, 'MAX_TOTAL', non_pdf_bytes - 1), \
                    self.assertRaisesRegex(ValueError, r'^SOURCE_CAPACITY_EXCEEDED: ep66/published-calls\.json \([0-9.]+/[0-9.]+ MiB\)$'):
                self.collect(root, request)

    def test_under_capacity_collects_exact_same_file_set_and_mainline_only_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); put, ep, request = self.episode_tree(root, 'fri')
            put('ep66/published-calls.json', json.dumps({'episode': 'ep66', 'pad': 'p'}).encode())
            put(f'{ep}/editorial-intake-sources/notes.json', b'{"notes":true}')
            put(f'{ep}/editorial-intake-sources/extra.pdf', b'%PDF-extra')
            put('data/raw/req.pdf', b'%PDF-req')
            put('data/raw/follow.json', b'{"follow":true}')
            put('data/raw/follow.pdf', b'%PDF-follow')
            brief = {
                'episode': ep, 'air_date': request['air_date'], 'slot_type': 'fri', 'phase': 'research',
                'required_inputs': [
                    self.pin(root, f'{ep}/editorial-intake-sources/notes.json'),
                    self.pin(root, 'data/raw/req.pdf'),
                ],
                'supporting': [{'path': 'data/raw/follow.json'}, {'path': 'data/raw/follow.pdf'}],
            }
            put(f'{ep}/cowork/brief.research.json', json.dumps(brief).encode())
            snapshot = self.collect(root, request)
            expected_paths = {
                'episode-registry.json',
                f'{ep}/cowork/brief.research.json',
                f'{ep}/editorial-intake-sources/notes.json',
                f'{ep}/editorial-intake-sources/extra.pdf',
                'data/raw/req.pdf',
                'data/raw/follow.json',
                'data/raw/follow.pdf',
                'ep66/published-calls.json',
                'ep66/deliverables.json',
                'ep66/每週台股大小事/EP66-cards.html',
                'ep66/每週台股大小事/EP66-cards-01.png',
                f'{ep}/下週族群風向/card-data.json',
                'vendor/fonts/SOURCE.json',
                'vendor/fonts/Gloock-Regular.ttf',
            }
            self.assertEqual(snapshot['files'][0]['path'], 'episode-registry.json')
            self.assertEqual({r['path'] for r in snapshot['files']}, expected_paths)
            self.assertFalse(any(':capacity' in gap for gap in snapshot['gaps']))
            for row in snapshot['files']:
                raw = (root / row['path']).read_bytes()
                self.assertEqual((row['bytes'], row['sha256'], base64.b64decode(row['base64'])),
                                 (len(raw), sha(raw), raw))
                self.assertEqual(row['readback']['sha256'], sha(raw))

            # mainline_only branch remains isolated from brief and PDFs.
            issuance_path = f'{ep}/{m.MAINLINE_ISSUANCE}'
            put(issuance_path, b'{"issuance":"ok"}')
            with patch.object(m, 'ROOT', root), patch.object(m.urllib.request, 'urlopen',
                    side_effect=lambda req, timeout: io.BytesIO(m.IDENTITY[req.full_url.split('/computeMetadata/v1/')[1]].encode())):
                mainline = m.collect(request, mainline_only=True)
            self.assertEqual({r['path'] for r in mainline['files']}, {'episode-registry.json', issuance_path})

    def test_mac_local_over_capacity_pinned_pdf_glob_dedup_and_grow_during_hash(self):
        # mac_local=True over-capacity pinned PDF goes through open_original:
        # valid SHA degrades to :capacity gap; mismatched SHA still stops.
        with tempfile.TemporaryDirectory() as tmp:
            helper = MacFormalRootTest()
            volume, clone, root = helper.tree(Path(tmp).resolve())
            put = self.materials_tree(root)
            pdf_raw = b'%PDF-mac' + b'm' * 1200
            put('data/raw/doc-mac.pdf', pdf_raw)
            good_ref = self.pin(root, 'data/raw/doc-mac.pdf')
            put('ep68/cowork/brief.research.json', json.dumps({'required_inputs': [good_ref]}).encode())
            request = {'episode': 'auto', 'air_date': '2026-10-30', 'slot': 'fri', 'require_active': True}
            with patch.object(m, 'MAX_FILE', 900):
                snapshot = helper.context(volume, clone, root, call=lambda: m.collect(request, mac_local=True))
            self.assertNotIn('data/raw/doc-mac.pdf', [r['path'] for r in snapshot['files']])
            self.assertEqual(snapshot['gaps'].count('data/raw/doc-mac.pdf:capacity'), 1)
            bad_ref = {**good_ref, 'sha256': '0' * 64}
            put('ep68/cowork/brief.research.json', json.dumps({'required_inputs': [bad_ref]}).encode())
            with patch.object(m, 'MAX_FILE', 900), self.assertRaisesRegex(
                    ValueError, r'^SOURCE_REFERENCE_BINDING_MISMATCH: data/raw/doc-mac\.pdf$'):
                helper.context(volume, clone, root, call=lambda: m.collect(request, mac_local=True))

        # Same PDF in both required_inputs and editorial-intake-sources glob while over capacity
        # logs exactly one :capacity gap and is not collected.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); put, ep, request = self.episode_tree(root, 'wed')
            rel = f'{ep}/editorial-intake-sources/both.pdf'
            put(rel, b'%PDF-both' + b'b' * 1200)
            put(f'{ep}/cowork/brief.research.json', json.dumps({'required_inputs': [self.pin(root, rel)]}).encode())
            with patch.object(m, 'MAX_FILE', 900):
                snapshot = self.collect(root, request)
            self.assertNotIn(rel, [r['path'] for r in snapshot['files']])
            self.assertEqual(snapshot['gaps'].count(f'{rel}:capacity'), 1)

        # Over-capacity pinned PDF growing during streaming hash read raises SOURCE_CHANGED_DURING_READ.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); put, ep, request = self.episode_tree(root, 'wed')
            rel = 'data/raw/doc-grow.pdf'
            raw = b'%PDF-grow' + b'g' * 1200
            put(rel, raw)
            put(f'{ep}/cowork/brief.research.json', json.dumps({'required_inputs': [self.pin(root, rel)]}).encode())
            native_open = m.open_original
            def growing_open(source_root, path, mac_local):
                if Path(path) == source_root / rel:
                    return io.BytesIO(raw + b'!')
                return native_open(source_root, path, mac_local)
            with patch.object(m, 'MAX_FILE', 900), patch.object(m, 'open_original', growing_open), \
                    self.assertRaisesRegex(ValueError, r'^SOURCE_CHANGED_DURING_READ: data/raw/doc-grow\.pdf$'):
                self.collect(root, request)


if __name__ == '__main__': unittest.main()
