#!/usr/bin/env python3
"""JP-109: seal and materialize the macOS runtime from v9 TARGET content plus this PR's reviewed changes.

Content rule, per manifest path:
  * the working tree differs from the release base  -> this PR's bytes ("pr")
  * otherwise                                        -> v9 TARGET bytes ("v9"; e.g. episode-types.json,
                                                        cowork-workflow.md keep their v9 pins)
  * absent from v9 and unchanged from base            -> base bytes ("base")
File set = v9 vm manifest files | current vm manifest files | macOS extras. Linux node_modules,
venv and binaries are never part of it. No network, no host config, no secrets.

  --seal                write deploy/macmini-runtime-manifest.json
  --check               recompute and require the committed manifest to match exactly
  --materialize ROOT    copy the sealed files into ROOT/runtime (must not exist yet); with
                        --acceptance the Drive contract is re-rooted to ROOT, window opened to the
                        whole week and profile=acceptance, and the copied manifest is resealed
                        (marked acceptance) -- never valid for the formal root.
"""
import sys
sys.dont_write_bytecode = True
import argparse, hashlib, json, os, subprocess
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
BASE = '44aecc7411e314104372b792701e33abf77d49a4'
TARGET = '120da3cd7ae0771099fe41a37d108ab40c14403a'
VM_MANIFEST = 'deploy/vm-runtime-manifest.json'
MAC_MANIFEST = 'deploy/macmini-runtime-manifest.json'
MAC_CONTRACT = 'deploy/drive-candidate-runtime.macmini.json'
FORMAL_ROOT = '/Users/chenkuichen/Library/Application Support/jcv-podcast'
EXTRAS = [
    'deploy/launchd-macmini/lanes.json',
    'deploy/launchd-macmini/com.jcv.podcast.lane-scheduler.plist',
    'deploy/launchd-macmini/scheduler.macmini.example.json',
    MAC_CONTRACT,
    'podcast/tools/macmini-lane-scheduler.mjs',
    'podcast/tools/lib/macmini-clock.py',
    'podcast/tools/lib/outbound-slot-gate.mjs',
]
sha = lambda raw: hashlib.sha256(raw).hexdigest()


_CACHE = {}


def git_blob(commit, rel, root=REPO):
    """Exact Git blob bytes (one batched cat-file per commit); None when absent."""
    key = (str(root), commit)
    if key not in _CACHE:
        listing = subprocess.run(['git', 'ls-tree', '-r', '-z', commit], cwd=root, capture_output=True, check=True).stdout
        objects = {}
        for entry in listing.split(b'\0'):
            if not entry: continue
            meta, name = entry.split(b'\t', 1)
            mode, kind, oid = meta.split(b' ')
            if kind == b'blob': objects[name.decode()] = oid.decode()
        _CACHE[key] = (objects, {})
    objects, blobs = _CACHE[key]
    if rel not in objects: return None
    return blobs.get(rel) if rel in blobs else _fetch(root, objects, blobs, rel)


def _fetch(root, objects, blobs, rel):
    blobs[rel] = subprocess.run(['git', 'cat-file', 'blob', objects[rel]], cwd=root, capture_output=True, check=True).stdout
    return blobs[rel]


def prefetch(commit, paths, root=REPO):
    git_blob(commit, '', root)
    objects, blobs = _CACHE[(str(root), commit)]
    wanted = [p for p in paths if p in objects and p not in blobs]
    if not wanted: return
    out = subprocess.run(['git', 'cat-file', '--batch'], cwd=root, input=''.join(objects[p] + '\n' for p in wanted).encode(),
                         capture_output=True, check=True).stdout
    pos = 0
    for rel in wanted:
        header_end = out.index(b'\n', pos)
        oid, kind, size = out[pos:header_end].split(b' ')
        if kind != b'blob' or oid.decode() != objects[rel]: raise ValueError('MAC_RUNTIME_GIT_BATCH_MISMATCH')
        start = header_end + 1; end = start + int(size)
        blobs[rel] = out[start:end]; pos = end + 1


def compose(root=REPO):
    v9 = json.loads(git_blob(TARGET, VM_MANIFEST, root))
    current = json.loads((root/VM_MANIFEST).read_bytes())
    paths = sorted({r['path'] for r in v9['files']} | {r['path'] for r in current['files']} | set(EXTRAS))
    files, sources, payload = [], {}, {}
    prefetch(BASE, paths, root); prefetch(TARGET, paths, root)
    for rel in paths:
        if Path(rel).is_absolute() or '..' in Path(rel).parts: raise ValueError('MAC_RUNTIME_UNSAFE_PATH')
        work = (root/rel).read_bytes() if (root/rel).is_file() else None
        base, target = git_blob(BASE, rel, root), git_blob(TARGET, rel, root)
        if work is None: raise ValueError('MAC_RUNTIME_SOURCE_MISSING ' + rel)
        if work != base: raw, source = work, 'pr'
        elif target is not None: raw, source = target, 'v9'
        else: raw, source = base, 'base'
        payload[rel] = raw; sources[rel] = source
        files.append({'path': rel, 'sha256': sha(raw)})
    v9_pins = {r['path']: r['sha256'] for r in v9['files']}
    changed = [{'path': r['path'], 'v9_sha256': v9_pins.get(r['path']), 'sha256': r['sha256'], 'source': sources[r['path']]}
               for r in files if v9_pins.get(r['path']) != r['sha256']]
    manifest = {'schema': 'podcast-vm-runtime/v1', 'platform': 'darwin-arm64',
                'derived_from': {'v9_target': TARGET, 'v9_manifest_sha256': sha(git_blob(TARGET, VM_MANIFEST, root)), 'release_base': BASE},
                'content_rule': 'pr bytes where the tree differs from release_base, else v9 bytes',
                'v9_pinned_sources': {rel: sources[rel] for rel in ('podcast/tools/episode-types.json', 'podcast/cowork-workflow.md')},
                'changed_from_v9': changed, 'files': files}
    return manifest, payload


def dump(manifest):
    return (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode()


def materialize(dest_root, acceptance, codex=None, node=None, npm_offline=False):
    dest_root = Path(dest_root)
    if not dest_root.is_absolute() or '..' in dest_root.parts: raise ValueError('MAC_RUNTIME_ROOT_INVALID')
    if not acceptance and str(dest_root) != FORMAL_ROOT: raise ValueError('MAC_RUNTIME_FORMAL_ROOT_ONLY')
    if acceptance and str(dest_root) == FORMAL_ROOT: raise ValueError('MAC_RUNTIME_ACCEPTANCE_NOT_ON_FORMAL_ROOT')
    manifest, payload = compose()
    if dump(manifest) != (REPO/MAC_MANIFEST).read_bytes(): raise ValueError('MAC_RUNTIME_MANIFEST_STALE')
    runtime = dest_root/'runtime'
    if runtime.exists(): raise ValueError('MAC_RUNTIME_DESTINATION_EXISTS')
    old = os.umask(0o077)
    try:
        for row in manifest['files']:
            raw = payload[row['path']]
            if acceptance and row['path'] == MAC_CONTRACT:
                contract = json.loads(raw)
                for key in ('podcast_dir', 'candidate_root', 'received_root', 'state_root', 'lock_path'):
                    contract[key] = contract[key].replace(FORMAL_ROOT, str(dest_root), 1)
                if codex: contract['codex_binary'] = codex
                if node: contract['node_binary'] = node
                contract.update(profile='acceptance', window={'timezone': 'Asia/Taipei', 'weekdays': list(range(7)), 'start': '00:00', 'end': '23:59'})
                contract['generated_by'] = 'JP-109 acceptance re-root; never valid for the formal root'
                raw = (json.dumps(contract, ensure_ascii=False, indent=2) + '\n').encode()
                row['sha256'] = sha(raw)
            if sha(raw) != row['sha256']: raise ValueError('MAC_RUNTIME_SHA_MISMATCH ' + row['path'])
            target = runtime/row['path']; target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(raw)
            if row['path'].endswith(('.sh', '.py', '.mjs')): target.chmod(0o700)
        if acceptance: manifest['acceptance'] = {'root': str(dest_root)}
        out = runtime/MAC_MANIFEST; out.parent.mkdir(parents=True, exist_ok=True); out.write_bytes(dump(manifest))
    finally: os.umask(old)
    deps = None
    if npm_offline:
        # arm64 dependencies from package-lock.json via the local npm cache only (no registry, no
        # install scripts); never copied from a Linux tree.
        npm = Path(node or sys.executable).parent/'npm' if node else 'npm'
        subprocess.run([str(npm), 'ci', '--omit=dev', '--ignore-scripts', '--offline', '--no-audit', '--no-fund'], cwd=runtime, check=True,
                       env={'PATH': str(Path(node).parent) + ':/usr/bin:/bin' if node else os.environ['PATH'], 'HOME': os.environ['HOME']},
                       stdout=subprocess.DEVNULL)
        deps = {'node_modules': sorted(p.name for p in (runtime/'node_modules').iterdir() if not p.name.startswith('.')),
                'package_lock_sha256': sha((runtime/'package-lock.json').read_bytes())}
    return {'status': 'MATERIALIZED', 'runtime': str(runtime), 'files': len(manifest['files']), 'dependencies': deps,
            'manifest_sha256': sha((runtime/MAC_MANIFEST).read_bytes()), 'acceptance': acceptance}


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument('--seal', action='store_true'); g.add_argument('--check', action='store_true'); g.add_argument('--materialize', type=Path)
    p.add_argument('--acceptance', action='store_true')
    p.add_argument('--acceptance-codex', help='loopback app-server stand-in (acceptance only)')
    p.add_argument('--acceptance-node', help='node binary for the acceptance contract')
    p.add_argument('--npm-ci-offline', action='store_true', help='install arm64 npm deps from the local cache only')
    a = p.parse_args(argv)
    if a.seal:
        manifest, _ = compose(); (REPO/MAC_MANIFEST).write_bytes(dump(manifest))
        print(json.dumps({'status': 'SEALED', 'files': len(manifest['files']), 'changed_from_v9': len(manifest['changed_from_v9'])})); return 0
    if a.check:
        manifest, _ = compose()
        ok = dump(manifest) == (REPO/MAC_MANIFEST).read_bytes()
        print(json.dumps({'status': 'PASS' if ok else 'STALE', 'files': len(manifest['files']), 'changed_from_v9': len(manifest['changed_from_v9']),
                          'v9_pinned_sources': manifest['v9_pinned_sources']})); return 0 if ok else 1
    if (a.acceptance_codex or a.acceptance_node) and not a.acceptance: p.error('acceptance-only options')
    print(json.dumps(materialize(a.materialize, a.acceptance, a.acceptance_codex, a.acceptance_node, a.npm_ci_offline))); return 0


if __name__ == '__main__':
    sys.exit(main())
