"""Build or verify the sidecar from the exact TARGET, independent of checkout."""
import gzip
import hashlib
import json
import subprocess
import sys
import tarfile
from pathlib import Path

TARGET = '120da3cd7ae0771099fe41a37d108ab40c14403a'
MANIFEST = 'deploy/vm-runtime-manifest.json'
PIN = '9914ccf31bfeb255fbc5e2d9f24411b2db1e68f0c0e15a255f2adfbd0adc3665'


def inventory(raw):
    assert hashlib.sha256(raw).hexdigest() == PIN
    rows = json.loads(raw)['files']
    files = {r['path']: r['sha256'] for r in rows}
    assert len(files) == len(rows) == 479 and MANIFEST not in files
    return {MANIFEST: PIN, **files}


def verify(archive):
    with tarfile.open(archive, 'r:gz') as tar:
        files = inventory(tar.extractfile(MANIFEST).read())
        seen = set()
        for member in tar:
            if member.isdir():
                assert any(p.startswith(member.name.rstrip('/') + '/') for p in files)
                continue
            assert member.isfile() and member.name in files and member.name not in seen
            assert hashlib.sha256(tar.extractfile(member).read()).hexdigest() == files[member.name], member.name
            seen.add(member.name)
        assert seen == files.keys()
    print('TARGET_MANIFEST_FILES_OK 479')


if __name__ == '__main__':
    op, *args = sys.argv[1:]
    if op == 'build':
        repo, archive = args
        git = ['git', '-C', repo]
        files = inventory(subprocess.check_output([*git, 'show', f'{TARGET}:{MANIFEST}']))
        tar = subprocess.check_output([*git, 'archive', '--format=tar', TARGET, '--', *sorted(files)])
        with Path(archive).open('xb') as out:
            with gzip.GzipFile(filename='', fileobj=out, mode='wb', mtime=0) as gz:
                gz.write(tar)
        verify(archive)
    elif op == 'verify':
        verify(*args)
    else:
        raise SystemExit('build REPO ARCHIVE | verify ARCHIVE')
