import sys
sys.dont_write_bytecode = True
import importlib.util, json, hashlib, tempfile, unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('formal_reader', Path(__file__).parent / 'lib/drive-session/formal-reader.py')
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
sha = lambda raw: hashlib.sha256(raw).hexdigest()


class ReaderTest(unittest.TestCase):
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
