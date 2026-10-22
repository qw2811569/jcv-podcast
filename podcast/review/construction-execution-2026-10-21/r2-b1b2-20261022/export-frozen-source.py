"""Export an explicitly frozen Git tree and archive without editing its branch."""
from pathlib import Path
import datetime
import hashlib
import json
import os
import re
import subprocess
import sys
import time

OUT = Path(__file__).resolve().parent
MAIN = Path('/home/chenkuichen/app/jcv-podcast')
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
freeze = json.loads((OUT/sys.argv[1]).read_bytes())
head, expected_tree = freeze['head'], freeze['tree']
assert re.fullmatch('[0-9a-f]{40}', head) and re.fullmatch('[0-9a-f]{40}', expected_tree)
actual_tree = subprocess.check_output(['git','rev-parse',head+'^{tree}'],cwd=WT,text=True).strip()
assert actual_tree == expected_tree
started = time.monotonic()
out = OUT/('source-export-'+head[:12])
out.mkdir(exist_ok=False)
raw_tree = subprocess.check_output(['git','ls-tree','-r','-z','--full-tree',head],cwd=WT)
entries = raw_tree.split(b'\0')
assert entries[-1] == b'' and 0 < len(entries)-1 <= 20000
p = subprocess.Popen(['git','cat-file','--batch'],cwd=WT,stdin=subprocess.PIPE,stdout=subprocess.PIPE)
rows, total = [], 0
try:
    for entry in entries[:-1]:
        meta, path = entry.split(b'\t',1)
        mode, kind, blob = meta.decode('ascii').split()
        assert kind == 'blob' and mode in ('100644','100755','120000')
        p.stdin.write(blob.encode()+b'\n')
        p.stdin.flush()
        header = p.stdout.readline(256).decode().split()
        assert header[0] == blob and header[1] == 'blob'
        size = int(header[2])
        assert 0 <= size <= 64*1024**2
        total += size
        assert total <= 1024**3
        left, sha = size, hashlib.sha256()
        git_sha = hashlib.sha1(('blob '+str(size)+'\0').encode())
        while left:
            block = p.stdout.read(min(1048576,left))
            assert block
            left -= len(block)
            sha.update(block)
            git_sha.update(block)
        assert p.stdout.read(1) == b'\n' and git_sha.hexdigest() == blob
        rows.append({'path':path.decode('utf-8'),'mode':mode,'type':kind,
                     'blob':blob,'bytes':size,'sha256':sha.hexdigest()})
    p.stdin.close()
    assert p.wait(timeout=10) == 0
finally:
    if p.poll() is None:
        p.kill()
        p.wait()
doc = {'head':head,'tree':expected_tree,'rows':rows}
(out/'tree-rows.json').write_text(json.dumps(doc,indent=2)+'\n')
private = MAIN/'.tmp'/('p3-native-staging-'+head[:12])
private.mkdir(mode=0o700,parents=True,exist_ok=False)
archive = private/'source.tar.gz'
cmd = ['nice','-n','15','git','-c','gc.auto=0','archive','--format=tar.gz',
       '--output='+str(archive),head]
subprocess.run(cmd,cwd=WT,check=True,timeout=180)
os.chmod(archive,0o600)
digest = hashlib.sha256()
with archive.open('rb') as stream:
    while block := stream.read(1048576):
        digest.update(block)
seal = {'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'head':head,'tree':expected_tree,'rows':len(rows),'uncompressedBytes':total,
        'rowsSha256':hashlib.sha256(json.dumps(rows,sort_keys=True,separators=(',',':')).encode()).hexdigest(),
        'archive':{'path':str(archive),'bytes':archive.stat().st_size,'sha256':digest.hexdigest()},
        'seconds':round(time.monotonic()-started,3),
        'scope':'actual frozen Git source export/archive; not a CI witness or native installation',
        'frozenBranchWritten':False}
(out/'seal.json').write_text(json.dumps(seal,indent=2)+'\n')
print(json.dumps(seal))
