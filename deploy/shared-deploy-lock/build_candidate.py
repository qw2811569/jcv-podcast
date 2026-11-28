#!/usr/bin/env python3
"""Build the JP-107 read-only candidate from committed Git objects only.

    python3 deploy/shared-deploy-lock/build_candidate.py --commit <sha> --base <sha> --out <new dir> [--pr196-head <sha>]

Bytes come from `git archive` / `git cat-file` of the commit, never from the
working tree.  Without an approved #196 head the candidate is marked
INDEPENDENT_PARTS_ONLY (not the final package, NO-GO): it must be rebuilt and
re-drilled after #196's reviewed exact head is integrated.  The output
directory must not exist; everything written is made read-only.
"""
import argparse
import hashlib
import io
import json
import os
import subprocess
import sys
import tarfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
PREFIX = 'deploy/shared-deploy-lock/'
BASE_LOCK_MODULE = 'podcast/tools/lib/production-lock.mjs'
ROLES = {
    'deploy-staged.mjs': ('lock holder: holds podcast/data/.production-tick.lock for one retained entry chain', 'deploy', 'chenkuichen'),
    'reaper.py': ('child subreaper started by deploy-staged.mjs; returns after every descendant ended', 'deploy', 'chenkuichen'),
    'lockcheck.py': ('read-only OS-fact proof that the lock is held by the registered ancestor', 'deploy', 'chenkuichen'),
    'fence.py': ('retained entry run under deploy-staged.mjs: non-root startup fence of retired entries', 'deploy', 'chenkuichen'),
    'drill.py': ('isolated synthetic drill; not deployed', 'verification-only', None),
    'test_shared_deploy_lock.py': ('isolated regressions; not deployed', 'verification-only', None),
    'build_candidate.py': ('this builder; not deployed', 'verification-only', None),
    'test_controller_integration.py': ('JP-107 x #196 controller lock checks under the wrapper; not deployed', 'verification-only', None),
}
ALLOWED_WRITES = [
    {'path': '<runtime_root>/podcast/data/.production-tick.lock', 'by': 'deploy-staged.mjs',
     'what': 'exclusive create 0600 "<pid>\\n" and unlink of the same inode only'},
    {'path': '<retired entry top directory> (registry retire_batches, not recovery dependencies, not requires_root)', 'by': 'fence.py apply/rollback',
     'what': 'permission bits only: registered mode -> 0000 and back; journalled before the change'},
    {'path': '<fence state dir>/<operation id>/journal.jsonl', 'by': 'fence.py', 'what': 'new append-only journal outside every entry'},
]


def git(*args, binary=False):
    out = subprocess.run(['git', *args], cwd=REPO, capture_output=True, check=True)
    return out.stdout if binary else out.stdout.decode()


def sha(b):
    return hashlib.sha256(b).hexdigest()


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--commit', required=True)
    ap.add_argument('--base', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--pr196-head')
    args = ap.parse_args(argv)
    commit = git('rev-parse', '--verify', args.commit + '^{commit}').strip()
    base = git('rev-parse', '--verify', args.base + '^{commit}').strip()
    out = Path(args.out)
    out.mkdir(parents=False)  # must not exist
    tar_bytes = git('archive', '--format=tar', commit, PREFIX, binary=True)
    files = []
    for line in git('ls-tree', '-r', '-l', commit, PREFIX).splitlines():
        meta, path = line.split('\t', 1)
        mode, kind, obj, size = meta.split()
        if kind != 'blob' or mode not in ('100644', '100755'):
            raise SystemExit(f'UNSUPPORTED_ENTRY {path} {mode} {kind}')
        data = git('cat-file', 'blob', obj, binary=True)
        name = path[len(PREFIX):]
        role, deploy_role, owner = ROLES.get(name, ('unlisted', 'unlisted', None))
        if role == 'unlisted':
            raise SystemExit(f'UNLISTED_FILE {path}')
        files.append({'path': path, 'type': 'file', 'git_mode': mode, 'size': len(data), 'sha256': sha(data),
                      'role': role, 'deploy_role': deploy_role, 'expected_owner': owner})
    lock_module = git('show', f'{commit}:{BASE_LOCK_MODULE}', binary=True)
    manifest = {
        'schema': 'jp107-candidate-manifest/v1',
        'status': 'INDEPENDENT_PARTS_ONLY_NOT_FINAL_NO_GO' if not args.pr196_head else 'INTEGRATED_CANDIDATE_NO_GO',
        'jp107_commit': commit,
        'base_commit': base,
        'pr196_head': args.pr196_head,
        'pr196_note': None if args.pr196_head else 'no approved #196 exact head yet; final package, drill and rollback must be redone against it',
        'files': files,
        'archive': {'name': 'candidate.tar', 'sha256': sha(tar_bytes), 'size': len(tar_bytes), 'made_by': f'git archive --format=tar {commit} {PREFIX}'},
        'runtime_dependencies': [
            {'path': f'<runtime_root>/{BASE_LOCK_MODULE}', 'sha256_at_commit': sha(lock_module),
             'note': 'unchanged BASE lock module; the wrapper refuses any other bytes (registry production_lock_module_sha256)'},
            {'path': 'node (lanes use the same binary)', 'note': 'registry-independent; recorded in drill environment only'},
            {'path': 'python3', 'note': 'registry wrapper.python'},
        ],
        'allowed_writes': ALLOWED_WRITES,
        'not_included': ['registry (built from owner-signed production inventory; does not exist yet)',
                         '#196 controller integration', 'any production evidence'],
    }
    mbytes = (json.dumps(manifest, indent=1, ensure_ascii=False, sort_keys=True) + '\n').encode()
    (out / 'candidate.tar').write_bytes(tar_bytes)
    (out / 'MANIFEST.json').write_bytes(mbytes)
    with tarfile.open(fileobj=io.BytesIO(tar_bytes)) as t:
        t.extractall(out / 'files', filter='data')
    sums = [f'{sha(tar_bytes)}  candidate.tar', f'{sha(mbytes)}  MANIFEST.json'] + [f"{f['sha256']}  files/{f['path']}" for f in files]
    (out / 'PACKAGE-SHA256SUMS').write_text('\n'.join(sums) + '\n')
    psum = sha((out / 'PACKAGE-SHA256SUMS').read_bytes())
    for dirpath, dirnames, filenames in os.walk(out, topdown=False):
        for n in filenames:
            os.chmod(os.path.join(dirpath, n), 0o444)
        os.chmod(dirpath, 0o555)
    print(json.dumps({'out': str(out), 'manifest_sha256': sha(mbytes), 'package_sha256sums_sha256': psum,
                      'archive_sha256': sha(tar_bytes), 'status': manifest['status']}))
    return 0


if __name__ == '__main__':
    sys.exit(main())
