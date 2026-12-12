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

class UpperCaseExtensionTest(unittest.TestCase):
    """JP-41: an extension compares lower-cased; .ppt/.pptx pass the path checks, then are not transported.

    Runs the real Mac branch (source_context, open_original, list_directory) on the MacFormalRootTest
    fixture volume, then the real packet builder, receipt plan and card destination check on its output.
    Nothing reads the formal root, Google or Telegram."""
    HOST, VOLUME = MacFormalRootTest.HOST, MacFormalRootTest.VOLUME
    tree, context = MacFormalRootTest.tree, MacFormalRootTest.context
    EP, AIR = 'ep81', '2026-12-16'

    def setUp(self):
        tmp = tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name).resolve()
        self.volume, self.clone, self.root = self.tree(self.base)
        self.outside = self.base / 'outside'; self.outside.mkdir()

    def put(self, relative, raw):
        path = self.root / relative; path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw if isinstance(raw, bytes) else json.dumps(raw, ensure_ascii=False).encode())
        data = path.read_bytes()
        return {'role': 'input_' + str(len(relative)), 'path': relative, 'bytes': len(data), 'sha256': sha(data)}

    def wednesday(self, inputs=()):
        self.put('episode-registry.json', {'active_episode': self.EP, 'episodes': {
            'ep79': {'episode': 79, 'air_date': '2026-12-09', 'slot_type': 'wed', 'status': 'published'},
            self.EP: {'episode': 81, 'air_date': self.AIR, 'slot_type': 'wed', 'status': 'in_production'}}})
        self.put(f'{self.EP}/cowork/brief.research.json', {'episode': self.EP, 'air_date': self.AIR, 'slot_type': 'wed',
                                                           'phase': 'research', 'required_inputs': list(inputs)})
        return {'episode': self.EP, 'air_date': self.AIR, 'slot': 'wed'}

    def collect(self, request):
        return self.context(self.volume, self.clone, self.root, call=lambda: m.collect(request, mac_local=True))

    def mixed_tree(self):
        """Real-looking names with .PDF .PPTX .ppt .Png .JSON .MD .CSV mixed in."""
        inputs = [self.put(f'{self.EP}/research/2026Q3 台積電法說會.PDF', b'%PDF-1.7 fixture'),
                  self.put(f'{self.EP}/research/法說會 Deck.PPTX', b'PK\x03\x04 deck'),
                  self.put(f'{self.EP}/research/old-deck.ppt', b'\xd0\xcf\x11\xe0 deck'),
                  self.put(f'{self.EP}/research/產業筆記.MD', b'# notes'),
                  self.put(f'{self.EP}/research/持股明細.CSV', b'code\n2330\n'),
                  self.put(f'{self.EP}/research/法人買賣超.JSON', {'rows': []})]
        self.put(f'{self.EP}/weekly-scorecard-delivery.json', {'episode': self.EP, 'window': {'end': self.AIR}})
        self.put(f'{self.EP}/weekly-scorecard-{self.AIR}-data.CSV', b'code,day\n2330,2026-12-16(Wed)\n')
        self.put(f'{self.EP}/sector-board.json', {'episode': self.EP, 'window': {'as_of': self.AIR}})
        self.put(f'{self.EP}/event-法說會.JSON', {'events': []})
        self.put(f'{self.EP}/calendar-week.MD', b'# week')
        self.put(f'{self.EP}/deliverables.json', {'episode': 81, 'artifacts': {'weekly_scorecard': {'images': ['每週對帳單/EP81-cover.Png']}}})
        self.put(f'{self.EP}/每週對帳單/EP81-cover.Png', b'\x89PNG fixture')
        # The predecessor's template series, upper-case extensions included, goes to the card materials.
        self.put('ep79/deliverables.json', {'episode': 79, 'artifacts': {'weekly_scorecard': {
            'html': '每週對帳單/EP79-scorecard.HTML', 'images': ['每週對帳單/EP79-scorecard.Png']}}})
        self.put('ep79/每週對帳單/EP79-scorecard.HTML', b'<html>prior</html>')
        self.put('ep79/每週對帳單/EP79-scorecard.Png', b'\x89PNG prior')
        return inputs

    def test_mixed_upper_case_extensions_are_collected_and_presentations_are_not_transported(self):
        self.collect_mixed()

    def collect_mixed(self):
        inputs = self.mixed_tree()
        snapshot = self.collect(self.wednesday(inputs))
        paths = [row['path'] for row in snapshot['files']]
        for ref in inputs[:1] + inputs[3:]:
            self.assertIn(ref['path'], paths)
        for name in ('event-法說會.JSON', 'calendar-week.MD', f'weekly-scorecard-{self.AIR}-data.CSV', '每週對帳單/EP81-cover.Png'):
            self.assertEqual(paths.count(f'{self.EP}/{name}'), 1, name)
        self.assertIn(f'{self.EP}/weekly-scorecard-{self.AIR}-data.CSV', snapshot['card_plan_paths'])
        self.assertEqual(snapshot['not_transported'], sorted([inputs[1]['path'], inputs[2]['path']]))
        self.assertFalse([p for p in paths if p.lower().endswith(('.ppt', '.pptx'))])
        self.assertFalse([g for g in snapshot['gaps'] + snapshot['card_gaps'] if 'escape' in g.lower() or 'research/' in g])
        # The batch reader (Mac branch) takes .PDF/.Png rows and still refuses a presentation row.
        anchors = [{k: row[k] for k in ('path', 'bytes', 'sha256')} for row in snapshot['files'][:2]]
        rows = [{**{k: row[k] for k in ('path', 'bytes', 'sha256')}, 'offset': 0, 'length': row['bytes']}
                for row in snapshot['files'] if row['path'] in (inputs[0]['path'], f'{self.EP}/每週對帳單/EP81-cover.Png')]
        batch = self.context(self.volume, self.clone, self.root, call=lambda: m.read_source_batch({'anchors': anchors, 'rows': rows}, mac_local=True))
        self.assertEqual(sorted(batch['verified']), sorted(r['path'] for r in rows))
        deck = {**{k: inputs[1][k] for k in ('path', 'bytes', 'sha256')}, 'offset': 0, 'length': inputs[1]['bytes']}
        with self.assertRaisesRegex(ValueError, '^SOURCE_PATH_ESCAPE$'):
            self.context(self.volume, self.clone, self.root, call=lambda: m.read_source_batch({'anchors': anchors, 'rows': [deck]}, mac_local=True))
        return snapshot, inputs

    def test_packet_receipt_and_card_check_agree_on_not_transported(self):
        """prepare-drive-session (manifest), drive-batch-plan/receipt and drive-cycle on one collected fixture."""
        snapshot, inputs = self.collect_mixed()
        # A snapshot that still carries presentation bytes (an older or forged one) never turns them into upload rows.
        deck_raw = (self.root / inputs[1]['path']).read_bytes()
        snapshot['files'].append({'path': inputs[1]['path'], 'bytes': len(deck_raw), 'sha256': sha(deck_raw),
                                  'base64': base64.b64encode(deck_raw).decode(),
                                  'readback': {'host': m.MAC_LOCAL, 'path': str(self.root / inputs[1]['path']), 'sha256': sha(deck_raw)}})
        work = self.base / 'work'; work.mkdir()
        (work / 'snapshot.json').write_text(json.dumps(snapshot, ensure_ascii=False))
        script = ("import fs from 'node:fs';const [mod,snap,out,root]=process.argv.slice(1);const {buildSession}=await import(mod);"
                  "const r=buildSession({snapshot:JSON.parse(fs.readFileSync(snap,'utf8')),out,dataAsOf:'2026-12-16',macLocal:true,formalRoot:root,dryrun:true});"
                  "console.log(JSON.stringify({manifest:r.manifest}))")
        result = subprocess.run(['node', '--input-type=module', '-e', script, (Path(__file__).parent / 'prepare-drive-session.mjs').as_uri(),
                                 str(work / 'snapshot.json'), str(work / 'session'), str(self.root)], capture_output=True, text=True, timeout=120)
        self.assertEqual(result.returncode, 0, result.stderr[-1500:])
        manifest = json.loads(Path(json.loads(result.stdout.strip().splitlines()[-1])['manifest']).read_text())
        sources = {row['source']: row['mime_type'] for row in manifest['files']}
        self.assertEqual(manifest['not_transported'], [inputs[1]['path'], inputs[2]['path']])
        self.assertFalse([s for s in sources if s.lower().endswith(('.ppt', '.pptx'))])
        self.assertEqual(sources[inputs[0]['path']], 'application/pdf')
        self.assertEqual(sources[inputs[3]['path']], 'text/markdown')
        self.assertEqual(sources[inputs[4]['path']], 'text/csv')
        self.assertEqual(sources[inputs[5]['path']], 'application/json')
        self.assertEqual(sources[f'{self.EP}/weekly-scorecard-{self.AIR}-data.CSV'], 'text/csv')
        self.assertNotIn(f'{self.EP}/weekly-scorecard-{self.AIR}-data.json|csv: missing', manifest['gaps'])
        start = next(Path(r['local_path']) for r in manifest['files'] if r['file_name'].startswith('START-HERE')).read_text()
        self.assertIn('未傳原件（簡報，C-P4-01）', start)
        # Card destinations: the .Png keeps its name and gets image/png; no presentation in the card plan.
        spec = importlib.util.spec_from_file_location('drive_cycle_jp41', Path(__file__).parent / 'drive-cycle.py')
        cycle = importlib.util.module_from_spec(spec); spec.loader.exec_module(cycle)
        cards = {row['source']: row for row in cycle.card_material_rows(manifest)[0]}
        self.assertEqual(cards['ep79/每週對帳單/EP79-scorecard.Png']['mime_type'], 'image/png')
        self.assertEqual(cards['ep79/每週對帳單/EP79-scorecard.Png']['file_name'], 'EP79-scorecard.Png')
        self.assertEqual(cards['ep79/每週對帳單/EP79-scorecard.HTML']['mime_type'], 'text/html')
        self.assertEqual(cards[f'{self.EP}/weekly-scorecard-{self.AIR}-data.CSV']['mime_type'], 'text/csv')
        self.assertFalse([s for s in cards if s.lower().endswith(('.ppt', '.pptx'))])
        # Receipt: the same brief through drive-batch-plan, then the arrival match. Presentations are
        # NOT_TRANSPORTED, never MISSING, and do not hold the batch open.
        receipt_spec = importlib.util.spec_from_file_location('drive_batch_receipt_jp41', Path(__file__).parent / 'drive-batch-receipt.py')
        receipt = importlib.util.module_from_spec(receipt_spec); receipt_spec.loader.exec_module(receipt)
        brief = json.loads((Path(__file__).parent.parent / 'ep60/cowork/brief.research.json').read_text())
        brief['required_inputs'] = [dict(brief['required_inputs'][0], role=f'input_{n}', **{k: ref[k] for k in ('path', 'bytes', 'sha256')})
                                    for n, ref in enumerate(inputs)]
        brief_text = json.dumps(brief, ensure_ascii=False).replace('ep81/', 'ep60/')
        brief = json.loads(brief_text)
        plan = receipt.contract({'mode': 'plan', 'brief': brief_text, 'brief_sha256': 'd' * 64, 'schema_root': str(Path(__file__).parent.parent)})
        self.assertTrue(plan['valid'], plan.get('errors'))
        self.assertEqual([item['route'] for item in plan['items']], ['inbox', 'boundary', 'boundary', 'inbox', 'inbox', 'inbox'])
        self.assertEqual(plan['transportable'], 4)
        items = [{'role': ref['role'], 'path': ref['path'], 'bytes': ref['bytes'], 'sha256': ref['sha256'],
                  'route': item['route'], 'inbox_name': item['inbox_name']} for ref, item in zip(brief['required_inputs'], plan['items'])]
        inbox = [{'id': f'id{n}', 'name': item['inbox_name'], 'bytes': ref['bytes'], 'sha256': ref['sha256']}
                 for n, (ref, item) in enumerate(zip(brief['required_inputs'], plan['items'])) if item['route'] == 'inbox']
        rows = receipt.match('ep60', 'wed', items, inbox, [], None)
        self.assertEqual([row['status'] for row in rows], ['VERIFIED', 'NOT_TRANSPORTED', 'NOT_TRANSPORTED', 'VERIFIED', 'VERIFIED', 'VERIFIED'])
        # The packet side applies the very same rule to the very same paths.
        node = ('import { routedOutsidePacket } from %s; console.log(JSON.stringify(JSON.parse(process.argv[1])'
                '.map(p => routedOutsidePacket(p, "ep60", "wed"))))') % json.dumps((Path(__file__).parent / 'prepare-drive-session.mjs').as_uri())
        packet_side = json.loads(subprocess.run(['node', '--input-type=module', '-e', node, json.dumps([r['path'] for r in items])],
                                                capture_output=True, text=True, check=True).stdout)
        self.assertEqual(packet_side, [item['route'] == 'boundary' for item in plan['items']])

    def test_presentation_still_passes_the_original_path_checks_first(self):
        for bad in (f'{self.EP}/research/deck\x01.pptx', f'{self.EP}/.hidden/deck.PPTX', f'{self.EP}/research/../deck.ppt',
                    '/abs/deck.pptx', f'{self.EP}\\deck.pptx', f'{self.EP}//deck.PPT'):
            with self.subTest(bad):
                request = self.wednesday([{'path': bad, 'bytes': 3, 'sha256': 'a' * 64}])
                with self.assertRaisesRegex(ValueError, '^SOURCE_PATH_ESCAPE$'):
                    self.collect(request)

    def test_symlinked_presentation_or_parent_is_refused_not_listed(self):
        (self.outside / 'deck.PPTX').write_bytes(b'PK outside')
        (self.root / self.EP / 'research').mkdir(parents=True)
        (self.root / self.EP / 'research/deck.PPTX').symlink_to(self.outside / 'deck.PPTX')
        (self.root / self.EP / 'linked').symlink_to(self.outside)
        for relative in (f'{self.EP}/research/deck.PPTX', f'{self.EP}/linked/deck.PPTX'):
            with self.subTest(relative):
                request = self.wednesday([{'path': relative, 'bytes': 10, 'sha256': 'a' * 64}])
                with self.assertRaisesRegex(ValueError, '^SOURCE_REQUIRED_SYMLINK: ' + re.escape(relative) + '$'):
                    self.collect(request)

    def test_directory_listing_uses_the_verified_descriptor_never_a_path(self):
        source = (Path(__file__).parent / 'lib/drive-session/formal-reader.py').read_text()
        self.assertEqual(re.findall(r'os\.listdir\(([^)]*)\)', source), ['directory'])
        self.assertEqual(source.count('.glob('), 1)  # the one existing supplement glob, no new one
        (self.root / self.EP).mkdir()
        (self.root / self.EP / 'swapped').symlink_to(self.outside)
        (self.outside / f'weekly-scorecard-{self.AIR}-data.CSV').write_bytes(b'outside')
        def listing(relative, mac_local):
            def call():
                m.source_context(True)  # the Mac walk only runs below a verified root
                return m.list_directory(self.root, relative, mac_local)
            return self.context(self.volume, self.clone, self.root, call=call)
        self.assertIn('swapped', listing(self.EP, True))
        for mac_local in (True, False):
            with self.subTest(mac_local=mac_local), self.assertRaises(OSError):
                listing(f'{self.EP}/swapped', mac_local)
        # The card lookup asks the descriptor walk for the episode folder, on the Mac branch.
        calls = []
        real = m.list_directory
        def recorded(root, relative, mac_local):
            calls.append((relative, mac_local)); return real(root, relative, mac_local)
        self.put(f'{self.EP}/weekly-scorecard-delivery.json', {'episode': self.EP, 'window': {'end': self.AIR}})
        with patch.object(m, 'list_directory', recorded):
            snapshot = self.collect(self.wednesday())
        self.assertIn((self.EP, True), calls)
        self.assertFalse([row for row in snapshot['files'] if 'outside' in base64.b64decode(row['base64']).decode('latin1')])

    def require_case_sensitive(self):
        probe = self.base / 'case-probe'; probe.write_bytes(b'')
        if (self.base / 'CASE-PROBE').exists():
            self.skipTest('case-insensitive TMPDIR; run on a case-sensitive volume (the formal SSD is one) or CI Linux')

    def test_presentation_is_required_and_checked_on_the_descriptor_before_it_is_listed(self):
        """Review R1: a brief presentation is listed not transported only after every check, the
        descriptor walk included; missing, dangling-linked or non-regular ones stop the run."""
        (self.root / self.EP / 'research').mkdir(parents=True)
        (self.root / self.EP / 'dangling').symlink_to(self.base / 'nowhere')
        (self.root / self.EP / 'research/folder.pptx').mkdir()
        os.mkfifo(self.root / self.EP / 'research/pipe.PPTX')
        for relative, code in ((f'{self.EP}/research/absent.PPTX', 'SOURCE_REQUIRED_MISSING'),
                               (f'{self.EP}/dangling/deck.PPTX', 'SOURCE_REQUIRED_SYMLINK'),
                               (f'{self.EP}/research/folder.pptx', 'SOURCE_REQUIRED_MISSING'),
                               (f'{self.EP}/research/pipe.PPTX', 'SOURCE_REQUIRED_MISSING')):
            with self.subTest(relative):
                with self.assertRaisesRegex(ValueError, '^' + code + ': ' + re.escape(relative) + '$'):
                    self.collect(self.wednesday([{'path': relative, 'bytes': 3, 'sha256': 'a' * 64}]))
        # The descriptor walk itself: a regular file passes, anything else is refused without opening it.
        self.put(f'{self.EP}/research/deck.PPTX', b'PK deck')
        def check(relative):
            def call():
                m.source_context(True)
                return m.verify_unopened_original(self.root, relative, True)
            return self.context(self.volume, self.clone, self.root, call=call)
        self.assertIsNone(check(f'{self.EP}/research/deck.PPTX'))
        with self.assertRaisesRegex(ValueError, '^SOURCE_NOT_REGULAR: '):
            check(f'{self.EP}/research/pipe.PPTX')
        (self.root / self.EP / 'research/link.pptx').symlink_to(self.root / self.EP / 'research/deck.PPTX')
        with self.assertRaisesRegex(ValueError, '^SOURCE_NOT_REGULAR: '):
            check(f'{self.EP}/research/link.pptx')
        with self.assertRaises(OSError):
            check(f'{self.EP}/dangling/deck.PPTX')

    def test_supplement_variants_come_only_from_the_descriptor_listing(self):
        """Review R1: the existing glob is unchanged; a linked folder is never listed for variants."""
        source = (Path(__file__).parent / 'lib/drive-session/formal-reader.py').read_text()
        self.assertIn("for path in sorted((root / episode).glob(pattern))", source)
        self.assertNotIn('[{c.lower()}{c.upper()}]', source)
        (self.outside / 'brief.writing.JSON').write_bytes(b'{}')
        (self.outside / 'shared-research.json').write_bytes(b'{}')
        (self.root / self.EP).mkdir()
        (self.root / self.EP / 'cowork').symlink_to(self.outside)
        listed = []
        real = m.list_directory
        def recorded(root, relative, mac_local):
            listed.append(relative); return real(root, relative, mac_local)
        with patch.object(m, 'list_directory', recorded):
            # The brief itself lives under cowork/: keep it out of the linked folder for this case.
            request = {'episode': self.EP, 'air_date': self.AIR, 'slot': 'wed'}
            self.put('episode-registry.json', {'active_episode': self.EP, 'episodes': {
                self.EP: {'episode': 81, 'air_date': self.AIR, 'slot_type': 'wed', 'status': 'in_production'}}})
            snapshot = self.collect(request)
        paths = [row['path'] for row in snapshot['files']]
        self.assertFalse([p for p in paths if p.startswith(f'{self.EP}/cowork/')])
        self.assertIn(f'{self.EP}/cowork', listed)  # asked, and the no-follow walk refused it
        # The lower-case file behind the link keeps its old outcome: found by the old glob, refused as a symlink.
        self.assertIn(f'{self.EP}/cowork/shared-research.json:symlink', snapshot['gaps'])

    def test_friday_sector_board_exclusion_and_pinned_route_inputs_ignore_extension_case(self):
        """Review R1: .JSON can neither slip the Friday sector-board exclusion nor skip a route pin."""
        board = self.put('ep82/sector-board.JSON', {'episode': 'ep82'})
        route = self.put('ep82/friday-release-route.JSON', {'route': 'app-owner-ruled'})
        self.put('episode-registry.json', {'active_episode': 'ep82', 'episodes': {
            'ep80': {'episode': 80, 'air_date': '2026-12-11', 'slot_type': 'fri', 'status': 'published'},
            'ep82': {'episode': 82, 'air_date': '2026-12-18', 'slot_type': 'fri', 'status': 'in_production'}}})
        self.put('ep82/cowork/brief.research.json', {'episode': 'ep82', 'required_inputs': [board]})
        request = {'episode': 'ep82', 'air_date': '2026-12-18', 'slot': 'fri'}
        snapshot = self.collect(request)
        self.assertNotIn('ep82/sector-board.JSON', [row['path'] for row in snapshot['files']])
        self.put('ep82/cowork/brief.writing.json', {'inputs': [{'path': route['path'], 'sha256': 'f' * 64}]})
        with self.assertRaisesRegex(ValueError, '^SOURCE_REFERENCE_BINDING_MISMATCH: ep82/friday-release-route.JSON$'):
            self.collect(request)
        self.put('ep82/cowork/brief.writing.json', {'inputs': [route]})
        self.assertIn(route['path'], [row['path'] for row in self.collect(request)['files']])

    def test_an_exact_reference_cannot_bypass_the_lower_case_authority(self):
        """Review R1: a brief naming a .JSON variant while the .json original exists, or one of two
        variants, stops instead of shipping both or picking one."""
        self.require_case_sensitive()
        lower = self.put(f'{self.EP}/event-a.json', b'{"lower": 1}')
        upper = self.put(f'{self.EP}/event-a.JSON', b'{"upper": 1}')
        with self.assertRaisesRegex(ValueError, '^SOURCE_EXTENSION_CASE_AMBIGUOUS: ep81/event-a.JSON$'):
            self.collect(self.wednesday([upper]))
        self.assertEqual([row['path'] for row in self.collect(self.wednesday([lower]))['files'] if 'event-a' in row['path']],
                         [lower['path']])
        (self.root / lower['path']).unlink()
        other = self.put(f'{self.EP}/event-a.Json', b'{"other": 1}')
        for ref in (upper, other):
            with self.subTest(ref['path']), self.assertRaisesRegex(ValueError, '^SOURCE_EXTENSION_CASE_AMBIGUOUS: '):
                self.collect(self.wednesday([ref]))
        (self.root / other['path']).unlink()
        self.assertIn(upper['path'], [row['path'] for row in self.collect(self.wednesday([upper]))['files']])

    def test_fixed_card_names_find_their_one_variant_and_two_variants_stay_a_gap(self):
        """Review R1: deliverables / scorecard delivery as .JSON alone are found and followed."""
        self.require_case_sensitive()  # the formal SSD volume is case-sensitive APFS
        self.put(f'{self.EP}/weekly-scorecard-delivery.JSON', {'episode': self.EP, 'window': {'end': self.AIR}})
        self.put(f'{self.EP}/weekly-scorecard-{self.AIR}-data.csv', b'code\n2330\n')
        self.put(f'{self.EP}/deliverables.JSON', {'episode': 81, 'artifacts': {'weekly_scorecard': {'images': ['每週對帳單/EP81-cover.png']}}})
        self.put(f'{self.EP}/每週對帳單/EP81-cover.png', b'\x89PNG fixture')
        snapshot = self.collect(self.wednesday())
        for name in ('deliverables.JSON', 'weekly-scorecard-delivery.JSON', f'weekly-scorecard-{self.AIR}-data.csv', '每週對帳單/EP81-cover.png'):
            self.assertIn(f'{self.EP}/{name}', snapshot['card_plan_paths'], name)
        self.assertFalse([g for g in snapshot['card_gaps'] if g.startswith(self.EP + '/') and ('deliverables' in g or 'weekly-scorecard-delivery' in g)], snapshot['card_gaps'])
        self.put(f'{self.EP}/deliverables.Json', {'episode': 81, 'artifacts': {}})
        snapshot = self.collect(self.wednesday())
        self.assertIn(f'{self.EP}/deliverables.json:extension_case_ambiguous', snapshot['card_gaps'])
        # Neither variant is taken; the lower-case name stays planned and is reported missing, as before.
        self.assertFalse([row['path'] for row in snapshot['files'] if row['path'].lower() == f'{self.EP}/deliverables.json'])
        self.assertIn(f'{self.EP}/deliverables.json:missing', snapshot['card_gaps'])

    def test_lower_case_original_is_the_authority_and_two_variants_alone_stop(self):
        self.require_case_sensitive()
        stem = f'{self.EP}/weekly-scorecard-{self.AIR}-data'
        self.put(f'{self.EP}/weekly-scorecard-delivery.json', {'episode': self.EP, 'window': {'end': self.AIR}})
        self.put(stem + '.json', b'{"lower": true}')
        self.put(stem + '.JSON', b'{"upper": true}')
        self.put(f'{self.EP}/event-a.json', b'{}'); self.put(f'{self.EP}/event-a.Json', b'{}')
        self.put(f'{self.EP}/event-b.JSON', b'{}'); self.put(f'{self.EP}/event-b.Json', b'{}')
        snapshot = self.collect(self.wednesday())
        paths = [row['path'] for row in snapshot['files']]
        self.assertIn(stem + '.json', paths); self.assertNotIn(stem + '.JSON', paths)
        self.assertIn(stem + '.json', snapshot['card_plan_paths']); self.assertNotIn(stem + '.JSON', snapshot['card_plan_paths'])
        self.assertIn(f'{self.EP}/event-a.json', paths); self.assertNotIn(f'{self.EP}/event-a.Json', paths)
        self.assertFalse([p for p in paths if p.startswith(f'{self.EP}/event-b.')])
        self.assertIn(f'{self.EP}/event-b.json:extension_case_ambiguous', snapshot['gaps'])
        # Card lookup: two variants with no lower-case original are a gap, neither is taken.
        (self.root / (stem + '.json')).unlink(); self.put(stem + '.Json', b'{}')
        snapshot = self.collect(self.wednesday())
        self.assertIn(stem + '.json:extension_case_ambiguous', snapshot['card_gaps'])
        self.assertFalse([p for p in snapshot['card_plan_paths'] if p.startswith(stem + '.') and p.lower().endswith('.json')])

    def test_supplement_patterns_keep_their_name_limits(self):
        self.require_case_sensitive()  # the formal SSD volume is case-sensitive APFS
        for relative in ('EVENT-a.json', 'Calendar-y.md', 'calendar-x.MD', 'event-c.JSON', 'research.MD', 'Editorial-thesis.md',
                         f'weekly-scorecard-{self.AIR}-data.Md', 'holdings-source.MD', 'eventx.json', 'cowork/STAGED/research-pack.md'):
            self.put(f'{self.EP}/{relative}', b'{}')
        paths = {row['path'] for row in self.collect(self.wednesday())['files']}
        for taken in ('calendar-x.MD', 'event-c.JSON', 'research.MD', 'holdings-source.MD'):
            self.assertIn(f'{self.EP}/{taken}', paths)
        for left in ('EVENT-a.json', 'Calendar-y.md', 'Editorial-thesis.md', f'weekly-scorecard-{self.AIR}-data.Md', 'eventx.json',
                     'cowork/STAGED/research-pack.md'):
            self.assertNotIn(f'{self.EP}/{left}', paths)


if __name__ == '__main__': unittest.main()
