#!/usr/bin/env python3
"""One-use retirement of five previously audited, reconstructable worktrees."""
from pathlib import Path
import datetime
import gzip
import hashlib
import importlib.util
import json
import os
import stat
import subprocess

OUT = Path(__file__).resolve().parent
MAIN = Path('/home/chenkuichen/app/jcv-podcast')
WORKER = OUT / 'worker2'
ALLOWED = {
    '/home/chenkuichen/app/jcv-podcast.worktrees/p3-friday-integration-20261021': '0c6bde3fdb5c4b50abdf977b5ee0b64a518dfe37',
    '/home/chenkuichen/app/jcv-podcast.worktrees/p3-m2-resume-20261021': '0c6bde3fdb5c4b50abdf977b5ee0b64a518dfe37',
    '/home/chenkuichen/app/jcv-podcast.worktrees/research-gate-pinned-61be6aef': '61be6aef29358dc57aba4f2d418f32c22cb59350',
    '/mnt/data/worktrees/p3-friday-r4-baseline': 'ea8b1d216ef1341ffc4bf41cf48076feee34a41e',
    '/home/chenkuichen/app/jcv-podcast.worktrees/friday-r11-peer-isolation': '35c27b4017b57b5c6561e19323e5b0dd7c1a3161',
}
spec = importlib.util.spec_from_file_location('cache_inventory', '/home/chenkuichen/.config/jcv-development/tools/dev-cache-clean.py')
scanner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(scanner)


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def run(args):
    p = subprocess.run(args, capture_output=True, text=True, timeout=90)
    return {'command': args, 'exit': p.returncode, 'stdout': p.stdout, 'stderr': p.stderr}


def git(path, *args):
    result = run(['git', '-C', str(path), *args])
    assert result['exit'] == 0, result
    return result['stdout'].strip()


def active_check(path, all_inodes):
    inodes, paths = scanner.open_files()
    inode_hits = sorted([list(x) for x in set(all_inodes) & inodes])
    path_hits = sorted(x for x in paths if x == str(path) or x.startswith(str(path) + '/'))
    process_hits = []
    needle = os.fsencode(path)
    for proc in Path('/proc').iterdir():
        if not proc.name.isdecimal():
            continue
        try:
            if proc.stat().st_uid != os.getuid():
                continue
            for field in ('cmdline', 'environ'):
                if needle in (proc / field).read_bytes():
                    process_hits.append({'pid': int(proc.name), 'field': field})
        except (FileNotFoundError, ProcessLookupError, PermissionError):
            continue
    worktrees = []
    for line in git(MAIN, 'worktree', 'list', '--porcelain').splitlines():
        if line.startswith('worktree '):
            worktrees.append(Path(line.removeprefix('worktree ')))
    aliases = []
    for tree in worktrees:
        if tree == path or not tree.exists():
            continue
        for link in tree.iterdir():
            if not link.is_symlink():
                continue
            raw = os.readlink(link)
            lexical = os.path.normpath(raw if os.path.isabs(raw) else str(link.parent / raw))
            resolved = str(link.resolve())
            if any(x == str(path) or x.startswith(str(path) + '/') for x in (lexical, resolved)):
                aliases.append({'link': str(link), 'lexical': lexical, 'resolved': resolved})
    result = {'at': now(), 'inodeHits': inode_hits, 'pathHits': path_hits, 'processArgumentOrEnvironmentHits': process_hits, 'aliasHits': aliases}
    assert not any((inode_hits, path_hits, process_hits, aliases)), result
    return result


def capture_tree(path, expected, conditional):
    assert str(path) in ALLOWED and ALLOWED[str(path)] == expected['head']
    assert not path.is_symlink() and path.resolve() == path
    assert git(path, 'rev-parse', 'HEAD') == expected['head']
    assert git(path, 'rev-parse', '--path-format=absolute', '--git-common-dir') == str(MAIN / '.git')
    branch = run(['git', '-C', str(path), 'symbolic-ref', '--quiet', '--short', 'HEAD'])
    assert branch['exit'] in (0, 1) and branch['stdout'].strip() == expected['branch']
    assert not git(path, 'diff', '--name-only', 'HEAD', '--')
    assert not git(path, 'diff', '--cached', '--name-only', '--')
    untracked = git(path, 'ls-files', '--others', '--exclude-standard', '-z').split('\0')
    ignored = git(path, 'ls-files', '--others', '--ignored', '--exclude-standard', '-z').split('\0')
    untracked = [x for x in untracked if x]
    ignored = [x for x in ignored if x]
    assert not ignored and untracked == (['node_modules'] if conditional else []), (untracked, ignored)
    manifest_path = WORKER / expected['manifest']
    manifest = json.loads(gzip.decompress(manifest_path.read_bytes()))
    tracked = {row['path']: row for row in manifest}
    actual, allocated, inodes = set(), 0, set()
    for directory, children, files in os.walk(path, followlinks=False):
        base = Path(directory)
        ds = base.lstat()
        allocated += ds.st_blocks * 512
        inodes.add((ds.st_dev, ds.st_ino))
        for name in list(children):
            if (base / name).is_symlink():
                children.remove(name)
                files.append(name)
        for name in files:
            item = base / name
            s = item.lstat()
            allocated += s.st_blocks * 512
            inodes.add((s.st_dev, s.st_ino))
            rel = str(item.relative_to(path))
            if rel == '.git' or conditional and rel == 'node_modules':
                continue
            assert rel in tracked, ('unexpected-leaf', rel)
            actual.add(rel)
            old = tracked[rel]
            current = {'dev': s.st_dev, 'inode': s.st_ino, 'mode': s.st_mode, 'nlink': s.st_nlink, 'size': s.st_size, 'mtime_ns': s.st_mtime_ns, 'ctime_ns': s.st_ctime_ns}
            assert all(current[k] == old[k] for k in current), ('changed-since-exact-hash', rel)
            assert stat.S_ISLNK(s.st_mode) or stat.S_ISREG(s.st_mode) and s.st_nlink == 1, ('unreclaimable-or-special', rel)
    assert actual == set(tracked)
    check = active_check(path, inodes)
    return {'head': expected['head'], 'branch': expected['branch'], 'manifestSha256': hashlib.sha256(manifest_path.read_bytes()).hexdigest(), 'trackedFiles': len(tracked), 'trackedIdentityUnchangedSinceExactBlobHash': True, 'untracked': untracked, 'ignored': ignored, 'allocatedBytesIncludingDirectories': allocated, 'active': check}


receipt_path = OUT / 'root-worktree-retirement.json'
assert not receipt_path.exists(), 'one-use receipt already exists; inspect it instead of rerunning'
ready = json.loads((WORKER / 'removable-worktrees.json').read_text())['items']
conditional = json.loads((WORKER / 'conditional-alias-worktree.json').read_text())['item']
receipt = {'schema': 'p3-explicit-clean-worktree-retirement/v1', 'startedAt': now(), 'scope': 'five audited reconstructable P3 worktrees; shared Git objects and branches preserved', 'before': scanner.snapshot(), 'items': [], 'actualRemovedAllocatedBytes': 0}


def save():
    receipt_path.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n')


save()
for expected in ready + [conditional]:
    path = Path(expected['path'])
    row = {'path': str(path), 'startedAt': now(), 'recoveryCommand': expected['recoveryCommand'], 'status': 'CHECKING'}
    receipt['items'].append(row)
    save()
    try:
        is_conditional = expected is conditional
        row['before'] = scanner.snapshot()
        row['validation'] = capture_tree(path, expected, is_conditional)
        if is_conditional:
            alias = path / 'node_modules'
            s = alias.lstat()
            old = expected['generatedDependencyAlias']
            assert stat.S_ISLNK(s.st_mode) and os.readlink(alias) == old['target']
            assert (s.st_ino, s.st_dev, s.st_size, s.st_mtime_ns) == (old['inode'], old['dev'], old['size'], old['mtime_ns'])
            assert str(alias.resolve()) == old['resolved']
            row['generatedAliasUnlink'] = {'path': str(alias), 'rawTarget': old['target'], 'resolvedTargetPreserved': old['resolved'], 'inode': s.st_ino, 'dev': s.st_dev}
            save()
            alias.unlink()
            assert Path(old['resolved']).is_dir()
            assert not git(path, 'status', '--porcelain=v1', '--untracked-files=all')
        save()
        row['remove'] = run(['git', '-C', str(MAIN), 'worktree', 'remove', str(path)])
        assert row['remove']['exit'] == 0, 'Git refused removal; preserve without --force'
        assert not path.exists()
        assert f'worktree {path}\n' not in git(MAIN, 'worktree', 'list', '--porcelain') + '\n'
        assert git(MAIN, 'cat-file', '-t', expected['head']) == 'commit'
        if expected['branch']:
            assert git(MAIN, 'rev-parse', 'refs/heads/' + expected['branch']) == expected['head']
        row['status'] = 'REMOVED_NO_FORCE_BRANCH_AND_COMMIT_PRESERVED'
        row['actualRemovedAllocatedBytes'] = row['validation']['allocatedBytesIncludingDirectories']
        receipt['actualRemovedAllocatedBytes'] += row['actualRemovedAllocatedBytes']
    except Exception as error:
        row['status'] = 'PRESERVED_OR_STOPPED_ON_FAILED_PRECONDITION'
        row['error'] = str(error)
    row['after'] = scanner.snapshot()
    row['completedAt'] = now()
    save()
    print(json.dumps({k: row.get(k) for k in ('path', 'status', 'actualRemovedAllocatedBytes', 'error')}, ensure_ascii=False), flush=True)
receipt['after'] = scanner.snapshot()
receipt['completedAt'] = now()
receipt['removedCount'] = sum(x['status'].startswith('REMOVED_NO_FORCE') for x in receipt['items'])
receipt['dfDeltaIsConcurrentNetChangeNotAttributedBytes'] = True
save()
print(json.dumps({'removedCount': receipt['removedCount'], 'actualRemovedAllocatedBytes': receipt['actualRemovedAllocatedBytes'], 'after': receipt['after']}), flush=True)
