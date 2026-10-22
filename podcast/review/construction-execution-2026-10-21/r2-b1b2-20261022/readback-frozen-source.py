"""Read back every Git archive member without extracting or changing its tree."""
from pathlib import Path
import datetime
import hashlib
import json
import os
import stat
import sys
import tarfile
import time

out = Path(__file__).resolve().parent
freeze = json.loads((out/sys.argv[1]).read_bytes())
folder = out/('source-export-'+freeze['head'][:12])
source = json.loads((folder/'tree-rows.json').read_bytes())
seal = json.loads((folder/'seal.json').read_bytes())
assert source['head'] == seal['head'] == freeze['head']
assert source['tree'] == seal['tree'] == freeze['tree']
rows = {row['path']: row for row in source['rows']}
assert len(rows) == len(source['rows']) == seal['rows']
archive = Path(seal['archive']['path'])
signature = lambda s: (s.st_dev, s.st_ino, s.st_mode, s.st_uid, s.st_gid, s.st_size, s.st_mtime_ns, s.st_ctime_ns)
started = time.monotonic()
fd = os.open(archive, os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC)
with os.fdopen(fd, 'rb') as stream:
    before = os.fstat(stream.fileno())
    assert stat.S_ISREG(before.st_mode) and before.st_size == seal['archive']['bytes']
    digest = hashlib.sha256()
    while block := stream.read(1048576):
        digest.update(block)
    assert digest.hexdigest() == seal['archive']['sha256']
    stream.seek(0)
    seen = set()
    with tarfile.open(fileobj=stream, mode='r|gz') as package:
        for item in package:
            if item.isdir():
                continue
            assert item.name in rows and item.name not in seen
            seen.add(item.name)
            row = rows[item.name]
            assert row['type'] == 'blob'
            if row['mode'] == '120000':
                assert item.issym()
                raw = item.linkname.encode('utf-8')
                assert len(raw) == row['bytes'] and hashlib.sha256(raw).hexdigest() == row['sha256']
                assert hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest() == row['blob']
                continue
            assert item.isfile() and item.size == row['bytes']
            # Git records the executable bit, not the complete Unix mode.
            # Match native_trust._verify_artifact's original mode contract.
            assert row['mode'] == ('100755' if item.mode & 0o111 else '100644')
            digest = hashlib.sha256()
            blob = hashlib.sha1(b'blob '+str(item.size).encode()+b'\0')
            member = package.extractfile(item)
            total = 0
            while block := member.read(1048576):
                total += len(block)
                digest.update(block)
                blob.update(block)
            assert total == item.size and digest.hexdigest() == row['sha256'] and blob.hexdigest() == row['blob']
    assert seen == set(rows)
    assert signature(before) == signature(os.fstat(stream.fileno())) == signature(archive.lstat())
receipt = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
           'status': 'PASS_FULL_SOURCE_ARCHIVE_READBACK', 'head': freeze['head'], 'tree': freeze['tree'],
           'files': len(seen), 'archiveSha256': seal['archive']['sha256'],
           'seconds': round(time.monotonic()-started, 3),
           'typeModeBlobBytesSHAAllExact': True, 'fileWitnessStable': True,
           'modeContract': 'Git type and executable bit, as original native_trust._verify_artifact; not full Unix permissions',
           'scope': 'prepared transport source readback; not native installation/CI acceptance'}
with (folder/'readback.json').open('x') as stream:
    json.dump(receipt, stream, indent=2)
    stream.write('\n')
print(json.dumps(receipt))
