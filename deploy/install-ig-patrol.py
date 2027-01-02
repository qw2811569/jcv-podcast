#!/usr/bin/env python3
"""Prepare immutable IG patrol source/units from exact Git objects; does not activate."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

FILES = ('podcast/tools/ig-patrol.py', 'podcast/tools/public-release-context.py',
         'podcast/tools/ig-patrol-shortcode.mjs', 'podcast/tools/lib/instagram-publication.mjs',
         'podcast/tools/lib/research-mainline-strategy.mjs', 'podcast/tools/lib/emergency-closures.mjs', 'podcast/tools/lib/emergency-closures.json',
         'podcast/tools/lib/calendar-date.mjs', 'podcast/tools/lib/sha256.mjs',
         'podcast/tools/lib/pinned-python.mjs', 'podcast/tools/lib/pinned-python.json',
         'deploy/systemd-user/jcv-podcast-ig-patrol.service', 'deploy/systemd-user/jcv-podcast-ig-patrol.timer')


def require_linger():
    import getpass
    result = subprocess.check_output(['loginctl', 'show-user', getpass.getuser(), '--property=Linger'], text=True)
    if result.strip() != 'Linger=yes':
        raise ValueError('LINGER_YES_REQUIRED')


def prepare(repository, commit, releases, units, evidence, coordination):
    # Same Git-object/manifest/start-gate pattern as install-drive-feed.py, with a two-module closure.
    require_linger()
    if not re.fullmatch('[0-9a-f]{40}', commit):
        raise ValueError('EXACT_RELEASE_SHA_REQUIRED')
    for file in (releases, units, evidence, coordination):
        if (not file.is_absolute() or not re.fullmatch(r'[/A-Za-z0-9_.-]+', str(file))
                or '..' in file.parts or any(p.is_symlink() for p in (file, *file.parents))):
            raise ValueError('UNSAFE_INSTALL_PATH')
    def git(*args):
        return subprocess.check_output(['git', '--no-replace-objects', '-C', str(repository), *args],
                                       env={'PATH': '/usr/bin:/bin', 'GIT_CONFIG_NOSYSTEM': '1', 'GIT_CONFIG_GLOBAL': '/dev/null'})
    if git('rev-parse', commit + '^{commit}').decode().strip() != commit:
        raise ValueError('RELEASE_COMMIT_REQUIRED')
    blobs = {}
    for relative in FILES:
        if git('ls-tree', commit, '--', relative).decode().split(' ', 1)[0] not in ('100644', '100755'):
            raise ValueError('UNSAFE_SOURCE_FILE')
        blobs[relative] = git('show', commit + ':' + relative)
    digest = lambda raw: hashlib.sha256(raw).hexdigest()
    manifest = {'schema': 'ig-patrol-source/v1', 'release_sha': commit,
                'files': [{'path': name, 'bytes': len(raw), 'sha256': digest(raw)} for name, raw in blobs.items()]}
    blobs['source-manifest.json'] = (json.dumps(manifest, indent=2) + '\n').encode()
    sums = ''.join(digest(raw) + '  ' + name + '\n' for name, raw in sorted(blobs.items())).encode()
    blobs['SHA256SUMS'] = sums
    releases.mkdir(parents=True, exist_ok=True)
    destination = releases / commit
    if destination.exists():
        if destination.is_symlink() or any((destination / name).is_symlink() or not (destination / name).is_file()
                or (destination / name).read_bytes() != raw for name, raw in blobs.items()):
            raise ValueError('EXISTING_PIN_DRIFT_STOP')
    else:
        stage = Path(tempfile.mkdtemp(prefix='.stage-', dir=releases))
        for name, raw in blobs.items():
            file = stage / name
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(raw)
            file.chmod(0o444)
        for file in sorted(stage.rglob('*'), reverse=True):
            if file.is_dir():
                file.chmod(0o555)
        stage.chmod(0o555)
        os.rename(stage, destination)
    units.mkdir(parents=True, exist_ok=True)
    for suffix in ('service', 'timer'):
        name = 'jcv-podcast-ig-patrol.' + suffix
        raw = blobs['deploy/systemd-user/' + name].decode()
        for key, value in {'@SOURCE_ROOT@': destination, '@SOURCE_SUMS_SHA256@': digest(sums),
                           '@EVIDENCE_ROOT@': evidence, '@COORDINATION_FILE@': coordination}.items():
            raw = raw.replace(key, str(value))
        with (units / name).open('x') as output:
            output.write(raw)
    return {'status': 'PREPARED_ONLY', 'release_sha': commit, 'source_root': str(destination),
            'sums_sha256': digest(sums), 'unit_output': str(units), 'activated': False}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repository', type=Path, required=True)
    parser.add_argument('--release-sha', required=True)
    parser.add_argument('--releases-root', type=Path, required=True)
    parser.add_argument('--unit-output', type=Path, required=True)
    parser.add_argument('--evidence-root', type=Path, required=True)
    parser.add_argument('--coordination-file', type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(prepare(args.repository, args.release_sha, args.releases_root, args.unit_output,
                             args.evidence_root, args.coordination_file)))
