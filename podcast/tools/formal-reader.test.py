import sys
sys.dont_write_bytecode = True
import importlib.util, json, hashlib, base64, tempfile, unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('formal_reader', Path(__file__).parent / 'lib/drive-session/formal-reader.py')
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
sha = lambda raw: hashlib.sha256(raw).hexdigest()


class ReaderTest(unittest.TestCase):
    def collect(self, root):
        class Response:
            def __init__(self, value): self.value = value
            def __enter__(self): return self
            def __exit__(self, *_): pass
            def read(self): return self.value.encode()
        with patch.object(m, 'ROOT', root), patch.object(m.urllib.request, 'urlopen', side_effect=lambda request, timeout: Response(m.IDENTITY[request.full_url.split('/computeMetadata/v1/')[1]])):
            return m.collect({'episode': 'auto', 'air_date': '2026-10-30', 'slot': 'fri'})

    def materials_tree(self, root):
        def put(rel, raw):
            p = root/rel; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(raw)
        put('episode-registry.json', json.dumps({'active_episode': 'ep68', 'episodes': {
            'ep68': {'episode': 68, 'air_date': '2026-10-30', 'slot_type': 'fri', 'status': 'in_production'},
            'ep66': {'episode': 66, 'air_date': '2026-10-23', 'slot_type': 'fri', 'status': 'published'},
            'ep64': {'episode': 64, 'air_date': '2026-10-16', 'slot_type': 'fri', 'status': 'published'}}}).encode())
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
            with self.assertRaisesRegex(ValueError,'SOURCE_REFERENCE_BINDING_MISMATCH'):
                self.collect(root)

    def test_card_symlink_and_reference_escape_do_not_expand_binary_allowlist(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);put=self.materials_tree(root)
            put('ep68/下週族群風向/card-data.json',json.dumps({'refs':[
                {'path':'ep68/private.bin','sha256':sha(b'EXCLUDED')},
                {'path':'../../outside.png','sha256':sha(b'EXCLUDED')}]}).encode())
            (root/'ep66/每週台股大小事/EP66-linked.png').symlink_to(root/'ep68/private.bin')
            result=self.collect(root)
            self.assertFalse(any(r['path'].endswith(('private.bin','linked.png')) for r in result['files']))
            self.assertTrue(any(':symlink' in gap for gap in result['card_gaps']))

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


if __name__ == '__main__': unittest.main()
