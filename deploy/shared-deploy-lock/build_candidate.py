#!/usr/bin/env python3
"""Build the JP-107 read-only candidate from one committed, clean head.

    python3 deploy/shared-deploy-lock/build_candidate.py --commit <sha> --base <sha> --pr196-head <sha> --out <new dir>

Writes <out>/controller (the sealed controller package from
deploy/prod-controller/build_package.py, with shared-deploy-lock/ inside),
<out>/package (git archive of deploy/shared-deploy-lock/ incl. the
verification-only drill and tests), INSTALL-MANIFEST.json (per file: source
path and Git mode, archive mode, expected install mode/owner, size, SHA-256,
role) and PACKAGE-SHA256SUMS over all of it.  Refuses unless HEAD is the given
commit and deploy/ has no uncommitted change, so the bytes are the commit's.
The output directory must not exist; everything is made read-only.
Evidence is added later with --seal-evidence <out> (EVIDENCE-SHA256SUMS and
FINAL-SHA256SUMS binding the package sums and every raw evidence file).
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
DEPLOY_TOOLS = {'deploy-staged.mjs', 'reaper.py', 'lockcheck.py', 'fence.py'}
VERIFY_ONLY = {'drill.py', 'test_shared_deploy_lock.py', 'test_controller_integration.py', 'build_candidate.py'}
CONTROLLER_SOURCES = {'controller.py': 'deploy/prod-controller/controller.py', 'closure.py': 'deploy/prod-controller/closure.py',
                      'test_controller.py': 'deploy/prod-controller/test_controller.py',
                      'runtime-external-inputs.json': 'deploy/prod-controller/runtime-external-inputs.json'}
INSTALL = {'file_mode': '0444', 'dir_mode': '0555', 'owner': 'root:root', 'runs_as': 'chenkuichen (lock owner)'}


def git(*args, binary=False):
    out = subprocess.run(['git', *args], cwd=REPO, capture_output=True, check=True)
    return out.stdout if binary else out.stdout.decode()


def sha(b):
    return hashlib.sha256(b).hexdigest()


def git_modes(commit):
    modes = {}
    for line in git('ls-tree', '-r', '-z', '--full-tree', commit).split('\0'):
        if line:
            meta, path = line.split('\t', 1)
            modes[path] = meta.split()[0]
    return modes


def make_readonly(top):
    for dirpath, dirnames, filenames in os.walk(top, topdown=False):
        for n in filenames:
            os.chmod(os.path.join(dirpath, n), 0o444)
        os.chmod(dirpath, 0o555)


def build(args):
    commit = git('rev-parse', '--verify', args.commit + '^{commit}').strip()
    base = git('rev-parse', '--verify', args.base + '^{commit}').strip()
    if git('rev-parse', 'HEAD').strip() != commit or git('status', '--porcelain', '--', 'deploy').strip():
        raise SystemExit('HEAD_NOT_COMMIT_OR_DEPLOY_DIRTY')
    out = Path(args.out)
    out.mkdir(parents=False)
    modes = git_modes(commit)
    sys.path.insert(0, str(REPO / 'deploy/prod-controller'))
    import build_package
    seal = build_package.build(out / 'controller')
    rows = []
    for p in sorted((out / 'controller').rglob('*')):
        if not p.is_file():
            continue
        rel = str(p.relative_to(out / 'controller'))
        src = CONTROLLER_SOURCES.get(rel) or (PREFIX + rel.split('/', 1)[1] if rel.startswith('shared-deploy-lock/') else None)
        data = p.read_bytes()
        if src:
            if git('show', f'{commit}:{src}', binary=True) != data:
                raise SystemExit(f'NOT_COMMIT_BYTES {rel}')
        rows.append({'path': 'controller/' + rel, 'size': len(data), 'sha256': sha(data), 'source': src, 'source_git_mode': modes.get(src),
                     'archive_mode': None, 'install_mode': INSTALL['file_mode'], 'install_owner': INSTALL['owner'],
                     'role': 'deploy' if rel != 'test_controller.py' else 'sealed self-test',
                     'note': None if src else 'built from Git objects by build_package.py (seal.json, archives)'})
    tar_bytes = git('archive', '--format=tar', commit, PREFIX, binary=True)
    (out / 'package').mkdir()
    (out / 'package/candidate.tar').write_bytes(tar_bytes)
    with tarfile.open(fileobj=io.BytesIO(tar_bytes)) as t:
        members = {m.name: m for m in t.getmembers() if m.isfile()}
        t.extractall(out / 'package/files', filter='data')
    for name, m in sorted(members.items()):
        base_name = name[len(PREFIX):]
        if base_name not in DEPLOY_TOOLS | VERIFY_ONLY:
            raise SystemExit(f'UNLISTED_FILE {name}')
        data = (out / 'package/files' / name).read_bytes()
        rows.append({'path': 'package/files/' + name, 'size': len(data), 'sha256': sha(data), 'source': name, 'source_git_mode': modes.get(name),
                     'archive_mode': format(m.mode, '04o'), 'install_mode': INSTALL['file_mode'] if base_name in DEPLOY_TOOLS else None,
                     'install_owner': INSTALL['owner'] if base_name in DEPLOY_TOOLS else None,
                     'role': 'deploy tool (installed via controller/shared-deploy-lock)' if base_name in DEPLOY_TOOLS else 'verification only, not installed'})
    manifest = {'schema': 'jp107-install-manifest/v2', 'status': 'INTEGRATED_CANDIDATE_NO_GO', 'jp107_commit': commit, 'base_commit': base,
                'pr196_head': args.pr196_head, 'controller_seal_sha256': seal, 'install': INSTALL,
                'archive': {'path': 'package/candidate.tar', 'sha256': sha(tar_bytes), 'made_by': f'git archive --format=tar {commit} {PREFIX}'},
                'runtime_dependencies': [{'path': '<runtime_root>/podcast/tools/lib/production-lock.mjs',
                                          'sha256_at_commit': sha(git('show', f'{commit}:podcast/tools/lib/production-lock.mjs', binary=True)),
                                          'note': 'unchanged BASE lock module; refused if different (registry production_lock_module_sha256)'},
                                         {'path': '/etc/jcv-podcast/jp107-anchor.d/<registry sha256>.json', 'note': 'root-written trust anchor; not part of the package'}],
                'files': rows,
                'not_included': ['owner-approved registry and its trust anchor (from the signed production inventory; do not exist yet)', 'any production evidence']}
    mbytes = (json.dumps(manifest, indent=1, ensure_ascii=False, sort_keys=True) + '\n').encode()
    (out / 'INSTALL-MANIFEST.json').write_bytes(mbytes)
    sums = [f'{sha(mbytes)}  INSTALL-MANIFEST.json', f'{sha(tar_bytes)}  package/candidate.tar'] + [f"{r['sha256']}  {r['path']}" for r in rows]
    (out / 'PACKAGE-SHA256SUMS').write_text('\n'.join(sums) + '\n')
    make_readonly(out / 'controller')
    make_readonly(out / 'package')
    for n in ('INSTALL-MANIFEST.json', 'PACKAGE-SHA256SUMS'):
        os.chmod(out / n, 0o444)
    print(json.dumps({'out': str(out), 'package_sha256sums_sha256': sha((out / 'PACKAGE-SHA256SUMS').read_bytes()),
                      'install_manifest_sha256': sha(mbytes), 'controller_seal_sha256': seal, 'archive_sha256': sha(tar_bytes)}))


def verify_sums(out, sums_name='PACKAGE-SHA256SUMS'):
    bad = []
    for line in (Path(out) / sums_name).read_text().splitlines():
        h, rel = line.split('  ', 1)
        if sha((Path(out) / rel).read_bytes()) != h:
            bad.append(rel)
    return bad


def seal_evidence(out):
    out = Path(out)
    ev = sorted(p for p in (out / 'evidence').rglob('*') if p.is_file())
    lines = [f'{sha(p.read_bytes())}  {p.relative_to(out)}' for p in ev]
    (out / 'EVIDENCE-SHA256SUMS').write_text('\n'.join(lines) + '\n')
    final = [f"{sha((out / n).read_bytes())}  {n}" for n in ('PACKAGE-SHA256SUMS', 'EVIDENCE-SHA256SUMS')]
    if (out / 'SUMMARY.md').exists():
        final.append(f"{sha((out / 'SUMMARY.md').read_bytes())}  SUMMARY.md")
    (out / 'FINAL-SHA256SUMS').write_text('\n'.join(final) + '\n')
    for p in ev + [out / 'EVIDENCE-SHA256SUMS', out / 'FINAL-SHA256SUMS'] + ([out / 'SUMMARY.md'] if (out / 'SUMMARY.md').exists() else []):
        os.chmod(p, 0o444)
    print(json.dumps({'final_sha256sums_sha256': sha((out / 'FINAL-SHA256SUMS').read_bytes()), 'evidence_files': len(ev)}))


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--commit')
    ap.add_argument('--base')
    ap.add_argument('--pr196-head')
    ap.add_argument('--out')
    ap.add_argument('--verify')
    ap.add_argument('--seal-evidence')
    args = ap.parse_args(argv)
    if args.verify:
        bad = verify_sums(args.verify)
        print(json.dumps({'verified': not bad, 'bad': bad}))
        return 1 if bad else 0
    if args.seal_evidence:
        seal_evidence(args.seal_evidence)
        return 0
    if not (args.commit and args.base and args.pr196_head and args.out):
        ap.error('--commit --base --pr196-head --out required')
    build(args)
    return 0


if __name__ == '__main__':
    sys.exit(main())
