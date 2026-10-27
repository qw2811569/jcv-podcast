"""Read the actual CI checkout and bind every tracked row to this job.

This emits public Git metadata and hashes only. It does not fetch, change the
checkout, invoke tests, or issue release authority.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess

SHA40 = re.compile(r'[0-9a-f]{40}\Z')
MAX_FILE = 64 * 1024 * 1024
MAX_TOTAL = 1024 * 1024 * 1024
MAX_ROWS = 20000


def need(ok, reason):
    if not ok:
        raise ValueError(reason)


def git(repo, *args):
    env = {'PATH': '/usr/bin:/bin', 'LANG': 'C.UTF-8', 'LC_ALL': 'C.UTF-8',
           'GIT_CONFIG_NOSYSTEM': '1', 'GIT_CONFIG_GLOBAL': '/dev/null',
           'GIT_OPTIONAL_LOCKS': '0', 'GIT_TERMINAL_PROMPT': '0'}
    return subprocess.run(['/usr/bin/git', *args], cwd=repo, env=env,
                          capture_output=True, check=True, timeout=30).stdout


def signature(row):
    return (row.st_dev, row.st_ino, row.st_mode, row.st_uid, row.st_gid,
            row.st_size, row.st_mtime_ns, row.st_ctime_ns)


def parent_fd(root_fd, parts):
    fd = os.dup(root_fd)
    try:
        for part in parts:
            fresh = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC, dir_fd=fd)
            os.close(fd)
            fd = fresh
        return fd
    except BaseException:
        os.close(fd)
        raise


def read_row(root_fd, path, mode, blob):
    parts = path.split('/')
    need(all(p not in ('', '.', '..', '.git') for p in parts), 'CHECKOUT_PATH')
    parent = parent_fd(root_fd, parts[:-1])
    fd = None
    try:
        before = os.stat(parts[-1], dir_fd=parent, follow_symlinks=False)
        need(before.st_size <= MAX_FILE, 'CHECKOUT_FILE_BOUND')
        sha256 = hashlib.sha256()
        sha1 = hashlib.sha1(b'blob ' + str(before.st_size).encode() + b'\0')
        if mode == '120000':
            need(stat.S_ISLNK(before.st_mode), 'CHECKOUT_FILE_TYPE')
            raw = os.fsencode(os.readlink(parts[-1], dir_fd=parent))
            sha256.update(raw)
            sha1.update(raw)
            size = len(raw)
        else:
            need(mode in ('100644', '100755') and stat.S_ISREG(before.st_mode), 'CHECKOUT_FILE_TYPE')
            need(bool(before.st_mode & 0o111) == (mode == '100755'), 'CHECKOUT_EXEC_MODE')
            fd = os.open(parts[-1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC, dir_fd=parent)
            need(signature(os.fstat(fd)) == signature(before), 'CHECKOUT_FILE_DRIFT')
            size = 0
            while True:
                raw = os.read(fd, min(1024 * 1024, MAX_FILE + 1 - size))
                if not raw:
                    break
                size += len(raw)
                need(size <= MAX_FILE, 'CHECKOUT_FILE_BOUND')
                sha256.update(raw)
                sha1.update(raw)
            need(signature(os.fstat(fd)) == signature(before), 'CHECKOUT_FILE_DRIFT')
        need(size == before.st_size and sha1.hexdigest() == blob, 'CHECKOUT_BLOB_DRIFT')
        fresh = parent_fd(root_fd, parts[:-1])
        try:
            need((os.fstat(fresh).st_dev, os.fstat(fresh).st_ino) ==
                 (os.fstat(parent).st_dev, os.fstat(parent).st_ino), 'CHECKOUT_PARENT_DRIFT')
            need(signature(os.stat(parts[-1], dir_fd=fresh, follow_symlinks=False)) ==
                 signature(before), 'CHECKOUT_FILE_DRIFT')
        finally:
            os.close(fresh)
        return {'path': path, 'mode': mode, 'type': 'blob', 'blob': blob,
                'bytes': size, 'sha256': sha256.hexdigest()}
    finally:
        if fd is not None:
            os.close(fd)
        os.close(parent)


def collect(repo, env):
    repo = Path(repo)
    need(repo.is_absolute() and repo.resolve() == repo, 'CHECKOUT_PHYSICAL_REPO')
    need(env.get('GITHUB_REPOSITORY') == 'qw2811569/jcv-podcast', 'CHECKOUT_REPOSITORY')
    job = env.get('GITHUB_JOB')
    need(job in ('fast', 'friday-cards', 'bug45', 'friday-operator'), 'CHECKOUT_JOB')
    numbers = {}
    for source, target in [('GITHUB_RUN_ID', 'run_id'), ('GITHUB_RUN_ATTEMPT', 'attempt'),
                           ('P3_CHECK_RUN_ID', 'check_run_id')]:
        value = env.get(source, '')
        need(re.fullmatch(r'[1-9][0-9]{0,19}', value) is not None, 'CHECKOUT_JOB_IDENTITY')
        numbers[target] = int(value)
    source = env.get('P3_SOURCE_HEAD', '')
    need(SHA40.fullmatch(source) is not None, 'CHECKOUT_SOURCE_HEAD')
    top = git(repo, 'rev-parse', '--show-toplevel').decode().strip()
    need(top == str(repo), 'CHECKOUT_REPO_ROOT')
    head = git(repo, 'rev-parse', 'HEAD').decode().strip()
    tree = git(repo, 'rev-parse', 'HEAD^{tree}').decode().strip()
    header = git(repo, 'cat-file', 'commit', 'HEAD').split(b'\n\n', 1)[0].splitlines()
    parents = [line[7:].decode('ascii') for line in header if line.startswith(b'parent ')]
    need(SHA40.fullmatch(head) is not None and SHA40.fullmatch(tree) is not None and
         all(SHA40.fullmatch(p) is not None for p in parents), 'CHECKOUT_GIT_IDENTITY')
    need(head == source or len(parents) == 2 and source in parents, 'CHECKOUT_SOURCE_RELATION')
    raw_tree = git(repo, 'ls-tree', '-r', '-z', '--full-tree', 'HEAD')
    entries = raw_tree.split(b'\0')
    need(entries[-1] == b'' and 0 < len(entries) - 1 <= MAX_ROWS, 'CHECKOUT_TREE_BOUND')
    root_fd = os.open(repo, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
    rows = []
    total = 0
    try:
        for entry in entries[:-1]:
            meta, raw_path = entry.split(b'\t', 1)
            mode, kind, blob = meta.decode('ascii').split()
            need(kind == 'blob' and SHA40.fullmatch(blob) is not None, 'CHECKOUT_TREE_TYPE')
            row = read_row(root_fd, raw_path.decode('utf-8', 'strict'), mode, blob)
            total += row['bytes']
            need(total <= MAX_TOTAL, 'CHECKOUT_TOTAL_BOUND')
            rows.append(row)
    finally:
        os.close(root_fd)
    need(git(repo, 'rev-parse', 'HEAD').decode().strip() == head and
         git(repo, 'ls-tree', '-r', '-z', '--full-tree', 'HEAD') == raw_tree, 'CHECKOUT_GIT_DRIFT')
    identity = {'repository': env['GITHUB_REPOSITORY'], 'job': job, **numbers,
                'sourceHead': source, 'checkoutHead': head, 'parents': parents, 'tree': tree}
    seal = hashlib.sha256(json.dumps(rows, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
    return identity, rows, {'entries': len(rows), 'bytes': total, 'rowsSha256': seal}


def main():
    identity, rows, seal = collect(Path.cwd(), os.environ)
    print(json.dumps({'schema': 'p3-ci-checkout/v1', **identity}, sort_keys=True))
    for row in rows:
        print('P3_TREE_ROW ' + json.dumps(row, sort_keys=True, separators=(',', ':')))
    print(json.dumps({'schema': 'p3-ci-tree-seal/v1', **identity, **seal}, sort_keys=True))


if __name__ == '__main__':
    main()
