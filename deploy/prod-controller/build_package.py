#!/usr/bin/env python3
"""Build the sealed controller/ directory from this repo: sources here, the two archives from Git objects, then seal.json.
Local and offline: reads Git, writes only the new output directory. Deploys nothing.

  python3 deploy/prod-controller/build_package.py /abs/new/package/controller
"""
import sys
sys.dont_write_bytecode = True
import gzip, hashlib, io, json, pathlib, shutil, subprocess, tarfile
import controller as c
P = pathlib.Path
SOURCES = ('controller.py', 'closure.py', 'test_controller.py', 'runtime-external-inputs.json')
ARCHIVES = {'runtime.tar.gz': (c.TARGET, c.TARGET_MANIFEST), 'baseline-runtime.tar.gz': (c.BASE, c.BASE_MANIFEST)}
MANIFEST = 'deploy/vm-runtime-manifest.json'


def git(*args, data=None):
    return subprocess.run(['git', '-C', str(c.HERE), *args], input=data, stdout=subprocess.PIPE, check=True).stdout


def blobs(commit, paths):
    """Exact committed bytes, never the working tree."""
    raw = git('cat-file', '--batch', data=''.join(commit+':'+p+'\n' for p in paths).encode())
    result, at = {}, 0
    for path in paths:
        end = raw.index(b'\n', at); head = raw[at:end].split()
        c.need(len(head) == 3 and head[1] == b'blob', 'GIT_BLOB_REQUIRED '+commit+' '+path)
        result[path] = raw[end+1:end+1+int(head[2])]; at = end+2+int(head[2])
    return result


def archive(commit, manifest_sha):
    """Every manifest file plus the manifest, checked against the sealed hashes; same input gives the same bytes."""
    raw = blobs(commit, [MANIFEST])[MANIFEST]
    c.need(c.sha(raw) == manifest_sha, 'GIT_MANIFEST_MISMATCH '+commit)
    rows = json.loads(raw)['files']; files = blobs(commit, [r['path'] for r in rows])
    for r in rows: c.need(c.sha(files[r['path']]) == r['sha256'], 'GIT_FILE_MISMATCH '+r['path'])
    modes = {}
    for line in git('ls-tree', '-r', '-z', '--full-tree', commit).decode().split('\0'):
        if line: meta, path = line.split('\t', 1); modes[path] = meta.split()[0]
    out = io.BytesIO()
    with gzip.GzipFile(filename='', fileobj=out, mode='wb', mtime=0) as gz, tarfile.open(fileobj=gz, mode='w', format=tarfile.PAX_FORMAT) as tar:
        for path, data in [*files.items(), (MANIFEST, raw)]:
            c.need(modes[path] in ('100644', '100755'), 'GIT_MODE '+path)
            info = tarfile.TarInfo(path); info.size = len(data); info.mode = 0o755 if modes[path] == '100755' else 0o644
            tar.addfile(info, io.BytesIO(data))
    return out.getvalue(), set(files)


def build(out):
    out = P(out); out.mkdir(parents=True)  # a package directory is never reused
    for name in SOURCES: shutil.copyfile(c.HERE/name, out/name)
    # JP-107: the shared deploy lock tools travel sealed with the controller (same commit, listed in artifacts).
    (out/'shared-deploy-lock').mkdir()
    for name in c.SHARED_FILES: shutil.copyfile(c.SHARED/name, out/'shared-deploy-lock'/name)
    paths = {}
    for name, source in ARCHIVES.items():
        data, paths[name] = archive(*source); (out/name).write_bytes(data)
        c.need(len(paths[name]) == c.MANIFEST_COUNTS[source[1]], 'MANIFEST_COUNTS '+name)
    target, base = paths['runtime.tar.gz'], paths['baseline-runtime.tar.gz']
    c.need(base <= target and target-base == set(c.NEW_FILES) and len(target)+1 == c.ARCHIVE_ENTRIES, 'NEW_FILES_OR_ARCHIVE_ENTRIES')
    seal = {'schema': 'preflight-narrow-controller/v5', 'attempt': c.ATTEMPT, 'prior_attempts': c.PRIOR_ATTEMPTS, 'target': c.TARGET, 'manifest_sha256': c.TARGET_MANIFEST,
            'before': {'release': c.BASE, 'manifest_sha256': c.BASE_MANIFEST, 'config_sha256': c.BASE_CONFIG},
            'runtime_entries': c.MANIFEST_COUNTS[c.TARGET_MANIFEST], 'new_files': list(c.NEW_FILES), 'archive_entries': c.ARCHIVE_ENTRIES,
            'artifacts': {name: hashlib.sha256((out/name).read_bytes()).hexdigest() for name in
                          ('controller.py', 'closure.py', 'runtime-external-inputs.json', 'runtime.tar.gz', 'test_controller.py', 'baseline-runtime.tar.gz',
                           *('shared-deploy-lock/'+n for n in c.SHARED_FILES))}}
    (out/'seal.json').write_text(json.dumps(seal, ensure_ascii=False, indent=2)+'\n')
    return c.digest(out/'seal.json')


if __name__ == '__main__':
    c.need(len(sys.argv) == 2, 'USAGE: build_package.py <new output directory>')
    prefix = git('rev-parse', '--show-prefix').decode().strip()  # a real package comes from a commit; the test run may use edits
    committed = blobs('HEAD', [prefix+name for name in SOURCES])
    for name in SOURCES: c.need(committed[prefix+name] == (c.HERE/name).read_bytes(), 'UNCOMMITTED_SOURCE '+name)
    shared = blobs('HEAD', ['deploy/shared-deploy-lock/'+name for name in c.SHARED_FILES])
    for name in c.SHARED_FILES: c.need(shared['deploy/shared-deploy-lock/'+name] == (c.SHARED/name).read_bytes(), 'UNCOMMITTED_SOURCE shared-deploy-lock/'+name)
    print('commit', git('rev-parse', 'HEAD').decode().strip()); print('seal.json', build(sys.argv[1]))
