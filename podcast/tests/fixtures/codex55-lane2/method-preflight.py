"""Synthetic read-only method inputs for the real preflight; never contacts Drive."""
import contextlib
import json
from pathlib import Path
from unittest.mock import patch


@contextlib.contextmanager
def offline_methods(cycle, ready, ids=None):
    manifest = json.loads(Path(ready['manifest']).read_bytes())
    if ids is None:
        ids = {row['file_name']: row['file_id'] for row in ready['method_plan']['methods']}
    rows = {ids[row['file_name']]: row for row in manifest['method_candidates']}

    class ReadOnlyMethods:
        def listing(self, folder):
            assert folder == cycle.METHOD_FOLDER
            return {'files': [{'id': ident, 'title': row['file_name']} for ident, row in rows.items()]}

        def metadata(self, ident):
            row = rows[ident]
            return {'id': ident, 'title': row['file_name'], 'parent_ids': [row['folder_id']],
                    'mime_type': row['mime_type'], 'size': str(row['bytes'])}

        def raw(self, meta):
            return Path(rows[meta['id']]['local_path']).read_bytes()

        def close(self):
            pass

    with patch.object(cycle, 'native_drive', return_value=ReadOnlyMethods()):
        yield
