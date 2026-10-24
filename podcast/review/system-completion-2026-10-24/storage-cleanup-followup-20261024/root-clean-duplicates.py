#!/usr/bin/env python3
"""One-use allowlist cleanup; keep canonical browsers and every Git worktree."""
import hashlib
import json
import os
from pathlib import Path
import stat
from datetime import datetime, timezone

HERE = Path(__file__).resolve().parent
RECEIPT = HERE / 'root-duplicate-cleanup.json'
assert not RECEIPT.exists(), 'one-use receipt already exists'
inventory_path = HERE / 'c08-worker/inventory.json'
inventory_bytes = inventory_path.read_bytes()
assert hashlib.sha256(inventory_bytes).hexdigest() == '7f4849f42d85275af702e60164930c1ae911cb43d1d16517ba08307ad5201dd2'
inventory = json.loads(inventory_bytes)
payloads = inventory['browser_duplicate_comparison']
assert [x['temp'] for x in payloads] == [
    '/tmp/pr1451-browsers-j9Nu8A/chromium-1217',
    '/tmp/pr1451-browsers-j9Nu8A/chromium_headless_shell-1217',
    '/tmp/pr1451-browsers-j9Nu8A/ffmpeg-1011',
]
empties = inventory['empty_playwright_temp_candidates']['rows']
assert len(empties) == 2167

def sha(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()

def space():
    result = {}
    for p in ['/', '/mnt/data']:
        s = os.statvfs(p)
        result[p] = dict(available_bytes=s.f_bavail*s.f_frsize,
                         free_bytes=s.f_bfree*s.f_frsize)
    return result

def active_refs(paths):
    hits, denied = [], 0
    def match(value):
        return next((p for p in paths if value == p or value.startswith(p+'/')), None)
    for proc in Path('/proc').iterdir():
        if not proc.name.isdigit() or int(proc.name) == os.getpid():
            continue
        try:
            for part in ['cwd', 'exe']:
                p = match(os.readlink(proc/part))
                if p: hits.append(dict(pid=proc.name, kind=part, path=p))
            for arg in (proc/'cmdline').read_bytes().split(b'\0'):
                value = arg.decode(errors='replace')
                # Inspect path arguments only, never persist command bodies or env.
                p = match(value) if value.startswith('/') else None
                if p: hits.append(dict(pid=proc.name, kind='argv-path', path=p))
            for fd in (proc/'fd').iterdir():
                try: value = os.readlink(fd)
                except OSError: continue
                p = match(value.removesuffix(' (deleted)'))
                if p: hits.append(dict(pid=proc.name, kind='fd', path=p))
            for line in (proc/'maps').read_text().splitlines():
                parts = line.split(None, 5)
                p = match(parts[5].removesuffix(' (deleted)')) if len(parts)==6 else None
                if p: hits.append(dict(pid=proc.name, kind='maps', path=p))
        except PermissionError: denied += 1
        except (FileNotFoundError, ProcessLookupError): pass
    return dict(hits=hits, permission_limited_processes=denied)

def tree(path):
    files, directories = {}, []
    assert stat.S_ISDIR(path.lstat().st_mode) and not path.is_symlink()
    for root, ds, fs in os.walk(path, followlinks=False):
        for name in ds:
            p = Path(root)/name
            assert stat.S_ISDIR(p.lstat().st_mode), str(p)
            directories.append(p)
        for name in fs:
            p = Path(root)/name
            s = p.lstat()
            assert stat.S_ISREG(s.st_mode), str(p)
            files[p.relative_to(path).as_posix()] = s
    return files, directories

def identity(s):
    return (s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns, s.st_nlink)

result = dict(started_at=datetime.now(timezone.utc).isoformat(),
              before=space(), browser_payloads=[], empty_trees=[],
              previous_cleanup_bytes_not_recounted=6128201728)
candidate_paths = [x['temp'] for x in payloads] + [x['path'] for x in empties]
result['active_references_before'] = active_refs(candidate_paths)
assert not result['active_references_before']['hits']
verified = []
for row in payloads:
    temp, canonical = Path(row['temp']), Path(row['canonical'])
    assert canonical.parent == Path('/home/chenkuichen/.cache/ms-playwright')
    actual, directories = tree(temp)
    canonical_files, _ = tree(canonical)
    pins = {x['rel']:x for x in row['files']}
    assert set(actual) == set(canonical_files) == set(pins)
    for rel, s in actual.items():
        pin, cs = pins[rel], canonical_files[rel]
        assert (s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_nlink) == (
            pin['device'],pin['inode'],pin['bytes'],pin['mtime_ns'],1)
        assert (s.st_dev,s.st_ino) != (cs.st_dev,cs.st_ino)
        assert sha(temp/rel) == sha(canonical/rel) == pin['sha256']
    verified.append((temp,canonical,actual,directories))
assert sum(len(x[2]) for x in verified) == 600
result['active_references_at_delete'] = active_refs(candidate_paths)
assert not result['active_references_at_delete']['hits']
for temp, canonical, files, directories in verified:
    # Delete only the exact verified regular files. A new entry makes rmdir fail.
    removed_bytes = sum(s.st_blocks*512 for s in files.values())
    dir_bytes = sum(p.lstat().st_blocks*512 for p in [temp]+directories)
    for rel, original in files.items():
        p = temp/rel
        assert identity(p.lstat()) == identity(original), str(p)
        p.unlink()
    for p in sorted(directories,key=lambda p:len(p.parts),reverse=True): p.rmdir()
    temp.rmdir()
    result['browser_payloads'].append(dict(path=str(temp),canonical=str(canonical),
        deleted_files=len(files),allocated_bytes_removed=removed_bytes+dir_bytes,
        recovery='copy canonical directory to this exact temporary path'))

for row in empties:
    p = Path(row['path'])
    assert p.parent == Path('/tmp') and p.name.startswith(('playwright-artifacts-', 'playwright_chromiumdev_profile-'))
    entry = dict(path=str(p),deleted=False,allocated_bytes_removed=0)
    try:
        s = p.lstat()
        assert stat.S_ISDIR(s.st_mode)
        assert (s.st_dev,s.st_ino,s.st_mtime_ns) == (row['device'],row['inode'],row['mtime_ns'])
        files, directories = tree(p)
        assert not files
        assert set(map(str,directories)) == set(row['subdirectories'])
        allocated = sum(d.lstat().st_blocks*512 for d in [p]+directories)
        for d in sorted(directories,key=lambda d:len(d.parts),reverse=True): d.rmdir()
        p.rmdir()
        entry.update(deleted=True,allocated_bytes_removed=allocated)
    except (OSError,AssertionError) as e:
        entry['held_reason'] = type(e).__name__
    result['empty_trees'].append(entry)

assert Path('/tmp/pr1451-browsers-j9Nu8A/.links').is_dir()
protected = json.loads((HERE/'c08-worker/pins.json').read_text())['protected_inputs']
result['protected_inputs'] = [dict(path=x['path'],exact=Path(x['path']).stat().st_size==x['bytes']
    and sha(x['path'])==x['sha256']) for x in protected]
assert all(x['exact'] for x in result['protected_inputs'])
result['deleted_allocated_bytes'] = sum(x['allocated_bytes_removed'] for x in result['browser_payloads']+result['empty_trees'])
result['after'] = space()
result['finished_at'] = datetime.now(timezone.utc).isoformat()
RECEIPT.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(dict(deleted_allocated_bytes=result['deleted_allocated_bytes'],
    browser_files=sum(x['deleted_files'] for x in result['browser_payloads']),
    empty_trees_deleted=sum(x['deleted'] for x in result['empty_trees']),
    protected_exact=len(protected),before=result['before'],after=result['after'])))
