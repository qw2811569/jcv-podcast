from pathlib import Path
import datetime, hashlib, json, os, stat, subprocess

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
OUT = ROOT / 'podcast/review/system-completion-2026-10-24/storage-cleanup-followup-20261024/review-tree-retirement'
COMMON = Path('/home/chenkuichen/app/jcv-podcast/.git')
FINAL = OUT / 'root-remove-two-result.json'
assert not FINAL.exists(), 'one-use result already exists'
ENV = {**os.environ, 'GIT_OPTIONAL_LOCKS': '0'}
def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args], env=ENV)
def digest(b):
    return hashlib.sha256(b).hexdigest()
def write(name, value):
    with (OUT / name).open('x') as f:
        json.dump(value, f, ensure_ascii=False, indent=2)
        f.write('\n')
def available():
    return {p: os.statvfs(p).f_bavail * os.statvfs(p).f_frsize for p in ['/', '/mnt/data']}
manifest = json.loads((OUT / 'manifest.json').read_text())
assert digest((OUT / 'manifest.json').read_bytes()) == '3fdbaa737d3156469ccec433808190f11ead77588cbbe20ec96427ea19452b07'
for item in manifest['entries']:
    raw = (OUT / item['path']).read_bytes()
    assert len(raw) == item['bytes'] and digest(raw) == item['sha256'], item['path']
summary = json.loads((OUT / 'final-summary.json').read_text())
assert summary['status'] == 'TWO_READY_FOR_ROOT_FRESH_NO_FORCE_REMOVE'
assert git('rev-parse', 'HEAD').decode().strip() == summary['root_head']
pres = json.loads((OUT / 'root-preservation.json').read_text())
protected = {}
for row in pres:
    for item in row['accepted_source']:
        rel = item['path']
        raw = (ROOT / rel).read_bytes()
        assert digest(raw) == item['candidate_sha256'] == item['root_sha256'], rel
        protected[rel] = digest(raw)
rows = []
for target in summary['fresh_status']:
    tree = Path(target['tree'])
    detail = json.loads((OUT / (tree.name + '.json')).read_text())
    def tg(*args):
        return subprocess.check_output(['git', '-C', str(tree), *args], env=ENV)
    assert tree.resolve() == tree and tree.is_dir()
    assert tg('rev-parse', 'HEAD').decode().strip() == detail['head']
    assert tg('symbolic-ref', 'HEAD').decode().strip() == detail['branch']
    assert tg('rev-parse', '--path-format=absolute', '--git-common-dir').decode().strip() == str(COMMON)
    assert not tg('status', '--porcelain=v1', '--untracked-files=all', '--ignored=matching', '-z')
    assert not tg('ls-files', '--others', '--exclude-standard', '-z')
    assert not tg('ls-files', '--others', '--ignored', '--exclude-standard', '-z')
    assert not tg('diff', '--cached', '--exit-code', detail['head'], '--')
    entries = []
    for raw in tg('ls-tree', '-rz', '--full-tree', detail['head']).split(b'\0'):
        if raw:
            meta, rel = raw.split(b'\t', 1)
            mode, kind, oid = meta.decode().split()
            assert kind == 'blob' and mode in ['100644', '100755']
            entries.append((os.fsdecode(rel), mode, oid))
    cat = subprocess.Popen(['git', '-C', str(tree), 'cat-file', '--batch'], env=ENV,
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    census = hashlib.sha256()
    for rel, mode, oid in sorted(entries):
        path = tree / rel
        st = path.lstat()
        assert stat.S_ISREG(st.st_mode) and st.st_nlink == 1
        assert bool(st.st_mode & stat.S_IXUSR) == (mode == '100755')
        cat.stdin.write((oid + '\n').encode()); cat.stdin.flush()
        got, kind, size = cat.stdout.readline().decode().split()
        assert got == oid and kind == 'blob'
        size = int(size); h = hashlib.sha256()
        with path.open('rb') as f:
            remaining = size
            while remaining:
                n = min(1048576, remaining)
                expected = cat.stdout.read(n); actual = f.read(n)
                assert len(expected) == n and actual == expected, rel
                h.update(actual); remaining -= n
            assert not f.read(1)
        assert cat.stdout.read(1) == b'\n'
        after = path.lstat()
        assert (st.st_ino, st.st_size, st.st_mtime_ns, st.st_ctime_ns) == (after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns)
        census.update(json.dumps([rel, mode, oid, size, h.hexdigest()], ensure_ascii=False, separators=(',', ':')).encode() + b'\n')
    cat.stdin.close(); assert cat.wait(timeout=10) == 0
    assert census.hexdigest() == detail['tracked']['canonical_leaf_census_sha256']
    allowed = {rel for rel, _, _ in entries} | {'.git'}
    seen = set(); allocated = 0; inodes = 0
    for parent, dirs, files in os.walk(tree, followlinks=False):
        for name in ['.'] + dirs + files:
            path = Path(parent) if name == '.' else Path(parent) / name
            st = path.lstat()
            assert not stat.S_ISLNK(st.st_mode)
            if name in dirs: continue
            key = (st.st_dev, st.st_ino)
            if key not in seen:
                seen.add(key); allocated += st.st_blocks * 512; inodes += 1
            if not stat.S_ISDIR(st.st_mode):
                assert str(path.relative_to(tree)) in allowed
    assert allocated == detail['filesystem']['allocated_unique_inode_bytes']
    rows.append({'tree': str(tree), 'head': detail['head'], 'branch': detail['branch'],
        'allocated_bytes': allocated, 'inodes': inodes, 'fresh_tracked_exact': len(entries),
        'census_sha256': census.hexdigest(), 'commands': detail['commands']})
    print(json.dumps({'preflight_tree': tree.name, 'exact': len(entries), 'allocated_bytes': allocated}), flush=True)
proc = subprocess.run(['sudo', '-n', 'python3', str(OUT / 'proc-exact-readonly.py')], capture_output=True)
assert proc.returncode == 0 and not proc.stderr
state = json.loads(proc.stdout)
assert state['permission_denied'] == {} and not state['external_matches'] and not state['live_argv_input_matches']
write('root-fresh-process-snapshot.json', state)
before = available()
write('root-remove-two-preflight.json', {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'manifest_exact_entries': len(manifest['entries']), 'trees': rows, 'protected_sources': protected,
    'available_before': before, 'process_no_gaps_or_dependencies': True, 'mutations_yet': False})
result = {'schema': 'p3-root-two-review-worktree-retirement/v1', 'started_at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'status': 'IN_PROGRESS', 'trees': [], 'available_before': before}
with FINAL.open('x') as f: json.dump(result, f)
for row in rows:
    tree = Path(row['tree'])
    assert not subprocess.check_output(['git', '-C', str(tree), 'status', '--porcelain=v1', '--untracked-files=all', '--ignored=matching', '-z'], env=ENV)
    assert git('rev-parse', row['branch']).decode().strip() == row['head']
    command = row['commands']['root_fresh_no_force_remove_argv']
    assert '--force' not in command and command == ['git', '-C', str(ROOT), 'worktree', 'remove', str(tree)]
    done = subprocess.run(command, capture_output=True, env=ENV)
    record = {**row, 'remove_exit': done.returncode, 'stdout_sha256': digest(done.stdout), 'stderr_sha256': digest(done.stderr)}
    result['trees'].append(record)
    FINAL.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
    assert done.returncode == 0, done.stderr.decode(errors='replace')
    assert not tree.exists() and git('rev-parse', row['branch']).decode().strip() == row['head']
    assert ('worktree ' + str(tree) + '\n').encode() not in git('worktree', 'list', '--porcelain')
for rel, wanted in protected.items(): assert digest((ROOT / rel).read_bytes()) == wanted, rel
assert git('rev-parse', 'HEAD').decode().strip() == summary['root_head']
result.update(status='COMPLETED_NO_FORCE_BRANCHES_PRESERVED', finished_at=datetime.datetime.now(datetime.timezone.utc).isoformat(),
    reclaimed_allocated_bytes=sum(row['allocated_bytes'] for row in rows),
    unique_inode_count=sum(row['inodes'] for row in rows), protected_sources_unchanged=len(protected),
    available_after=available(), previous_reported_cleanup_bytes=12615839744,
    cumulative_reported_cleanup_bytes=12615839744 + sum(row['allocated_bytes'] for row in rows),
    accounting='allocated target bytes; df is concurrent net change and not attributed wholesale')
FINAL.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({key: result[key] for key in ['status', 'reclaimed_allocated_bytes', 'cumulative_reported_cleanup_bytes', 'available_after']}, ensure_ascii=False))
