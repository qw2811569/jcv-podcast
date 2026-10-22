"""One-shot exact-byte transport reconstruction of Root's git archive (not a test/release review).

Runs the SAME argv Root used, reads the whole package back, and compares bytes and
SHA256 to Root's two values. No normalisation, no parameter guessing, no rerun.
usage: python3 -I -B <this> <repo> <new-private-tmp-dir> <receipt.json>
"""
import datetime, hashlib, json, os, platform, subprocess, sys, zlib

HEAD = '3a2a6d1c639bd6391ec899e252723ac186682dae'
TREE = 'd7cf2a89b70c1419715e426f63f2346d97f3ada5'
BRANCH = 'p3/b3-r2-completion-20261022'
EXPECTED = {'bytes': 291032456, 'sha256': '451f6a8c2a02e479250692c142c2de8bf7adbb163c306240f041b54d68cf1b2e'}
repo, tmp, receipt_path = sys.argv[1:4]
now = lambda: datetime.datetime.now(datetime.timezone.utc).isoformat()


def git(*args):
    r = subprocess.run(['git', '-C', repo, *args], capture_output=True, text=True)
    return {'argv': ['git', '-C', repo, *args], 'exit': r.returncode, 'stdout': r.stdout.strip(), 'stderr': r.stderr.strip()[-2000:]}


def tool(argv):
    try:
        r = subprocess.run(argv, capture_output=True, text=True)
        return (r.stdout or r.stderr).strip().splitlines()[0]
    except OSError as exc:
        return 'unavailable: %s' % exc


def stat_row(st):
    return {k: getattr(st, k) for k in ('st_dev', 'st_ino', 'st_mode', 'st_nlink', 'st_uid', 'st_gid', 'st_size', 'st_mtime_ns', 'st_ctime_ns')}


out = {'schema': 'p3-source-artifact-transport-proof/v1', 'scope': 'exact-byte transport reconstruction only; NOT CLI/native/CI/Permit/baseline/release acceptance',
       'reviewerSession': 'session_014ssXXWA8Muu1wDgc3uyMPS', 'expectedFromRoot': EXPECTED,
       'versions': {'git': tool(['git', '--version']), 'gzip': tool(['gzip', '--version']), 'python': sys.version.split()[0],
                    'zlib': zlib.ZLIB_RUNTIME_VERSION, 'kernel': platform.release()}}
out['fetch'] = git('fetch', '--no-auto-maintenance', 'origin', BRANCH)
out['revParse'] = {'head': git('rev-parse', 'refs/remotes/origin/' + BRANCH), 'commit': git('rev-parse', HEAD + '^{commit}'),
                   'tree': git('rev-parse', HEAD + '^{tree}')}
identity_ok = (out['revParse']['head']['stdout'] == HEAD and out['revParse']['commit']['stdout'] == HEAD and
               out['revParse']['tree']['stdout'] == TREE)
out['identityExact'] = identity_ok
if not identity_ok:
    out['result'] = 'FAIL_SOURCE_IDENTITY'
else:
    assert os.path.isdir(tmp) and not os.listdir(tmp), 'private tmp must be new and empty'
    package = os.path.join(tmp, 'source.tar.gz')
    argv = ['git', 'archive', '--format=tar.gz', '--output=' + package, HEAD]
    start = now(); r = subprocess.run(argv, cwd=repo, capture_output=True, text=True); end = now()
    out['archive'] = {'argv': argv, 'cwd': repo, 'exit': r.returncode, 'stderr': r.stderr[-2000:], 'start': start, 'end': end}
    if r.returncode:
        out['result'] = 'FAIL_ARCHIVE_EXIT'
    else:
        fd = os.open(package, os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC)
        try:
            before = os.fstat(fd); digest = hashlib.sha256(); total = 0
            while True:
                chunk = os.read(fd, 1 << 20)
                if not chunk:
                    break
                digest.update(chunk); total += len(chunk)
            after = os.fstat(fd)
        finally:
            os.close(fd)
        path_stat = os.lstat(package)
        stable = stat_row(before) == stat_row(after) == stat_row(path_stat) and total == before.st_size
        out['readback'] = {'bytes': total, 'sha256': digest.hexdigest(), 'fdStatBefore': stat_row(before),
                           'fdStatAfter': stat_row(after), 'pathLstat': stat_row(path_stat), 'stable': stable}
        exact = stable and total == EXPECTED['bytes'] and digest.hexdigest() == EXPECTED['sha256']
        out['result'] = 'EXACT_BYTE_TRANSPORT_RECONSTRUCTION_PASS' if exact else 'FAIL_NOT_EXACT'
out['at'] = now()
with open(receipt_path, 'x') as stream:
    json.dump(out, stream, indent=1, sort_keys=True); stream.write('\n')
print(out['result'])
