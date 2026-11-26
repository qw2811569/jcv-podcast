"""Bind the known unresolved migration batch without rewriting historical state."""
import hashlib
import json
from pathlib import Path

SCHEMA = 'blocked-data-mirror-cutover/v1'
LEGACY_ROOT = Path('/Volumes/JCV-Projects/jcv-code-dev/local/state/jcv-podcast/blocked-data-mirror')
BATCH = 'weekly-20261123T182000254706+0800'
RESOLVED = 'RESOLVED_NOT_ON_DRIVE_OWNER_APPROVED'


def sha(path):
    if any(part.is_symlink() for part in (path, *path.parents)) or not path.is_file():
        raise ValueError('CUTOVER_FILE_MISSING_OR_UNSAFE: '+str(path))
    return hashlib.sha256(path.read_bytes()).hexdigest()


def evidence(root, *, allow_resolution=False):
    batch = root/'batches'/BATCH
    manifest, intent = batch/'manifest.json', batch/'upload-intent.json'
    manifest_sha, intent_sha = sha(manifest), sha(intent)
    recorded = json.loads(intent.read_bytes())
    if allow_resolution and recorded.get('status') == RESOLVED:
        original = recorded['original_intent_json'].encode()
        intent_sha = hashlib.sha256(original).hexdigest()
        if json.loads(original).get('manifest_sha256') != manifest_sha:
            raise ValueError('CUTOVER_ORIGINAL_INTENT_MANIFEST_MISMATCH')
    if recorded.get('manifest_sha256') != manifest_sha:
        raise ValueError('CUTOVER_INTENT_MANIFEST_MISMATCH')
    files = json.loads(manifest.read_bytes())['files']
    if not files:
        raise ValueError('CUTOVER_EMPTY_MANIFEST')
    for row in files:
        relative = Path(row['relative_path'])
        if relative.is_absolute() or '..' in relative.parts:
            raise ValueError('CUTOVER_MANIFEST_PATH_ESCAPE')
        path = root/'data-cache'/relative
        if sha(path) != row['sha256'] or path.stat().st_size != row['bytes']:
            raise ValueError('CUTOVER_ORIGINAL_MISMATCH: '+str(relative))
    return {'batch': BATCH, 'manifest_sha256': manifest_sha, 'intent_sha256': intent_sha, 'files': len(files)}


def verify_marker(root):
    marker_path = root/'cutover.json'
    sha(marker_path)
    marker = json.loads(marker_path.read_bytes())
    if marker.get('schema') != SCHEMA or marker.get('legacy_evidence') != evidence(root, allow_resolution=True):
        raise ValueError('MAC_CUTOVER_MARKER_INVALID')
    return marker
