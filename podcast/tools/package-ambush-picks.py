#!/usr/bin/env python3
"""Export committed canonical bytes for dev-channel/tools/ambush-picks; never uploads anything."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[2]
SOURCES = {
    'ambush-picks-v1.0.2.py': 'podcast/app-tools/ambush-picks/ambush-picks-v1.0.2.py',
    'README.md': 'podcast/app-tools/ambush-picks/README.md',
}


def package(out):
    commit = subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()
    blobs = {}
    for name, relative in SOURCES.items():
        raw = subprocess.check_output(['git', '-C', str(ROOT), 'show', commit + ':' + relative])
        if (ROOT / relative).is_symlink() or (ROOT / relative).read_bytes() != raw:
            raise ValueError('UNCOMMITTED_TOOL_SOURCE: ' + relative)
        blobs[name] = raw
    hashes = {name: hashlib.sha256(raw).hexdigest() for name, raw in blobs.items()}
    blobs['bundle-manifest.json'] = (json.dumps({
        'schema': 'ambush-picks-bundle/v1',
        'version': '1.0.2',
        'target_dir': 'dev-channel/tools/ambush-picks',
        'source_commit': commit,
        'files': [{
            'file_name': name,
            'repo_path': SOURCES[name],
            'bytes': len(blobs[name]),
            'sha256': digest,
        } for name, digest in hashes.items()],
    }, ensure_ascii=False, indent=2) + '\n').encode()
    blobs['SHA256SUMS'] = ''.join(
        hashlib.sha256(raw).hexdigest() + '  ' + name + '\n'
        for name, raw in blobs.items()
    ).encode()
    if any(p.is_symlink() for p in (out, *out.parents)):
        raise ValueError('OUTPUT_SYMLINK')
    out.mkdir(parents=True, exist_ok=False)
    for name, raw in blobs.items():
        with (out / name).open('xb') as stream:
            stream.write(raw)
    return {'status': 'PACKAGED_LOCAL_ONLY', 'source_commit': commit, 'files': len(blobs), 'out': str(out)}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    print(json.dumps(package(parser.parse_args().out.absolute()), ensure_ascii=False))
