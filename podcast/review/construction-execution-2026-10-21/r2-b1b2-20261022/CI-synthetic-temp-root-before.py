"""Reproduce the real CI TMPDIR mismatch without changing the frozen source."""
from pathlib import Path
import datetime
import hashlib
import json
import os
import subprocess
import tempfile
import time

out = Path(__file__).resolve().parent
wt = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
source = wt/'scripts/friday-operator/run-checks.py'
before = hashlib.sha256(source.read_bytes()).hexdigest()
assert os.getuid() == 1001 and os.getgid() == 1002
started = time.monotonic()
with tempfile.TemporaryDirectory(prefix='ci-synthetic-tmp-', dir=Path('/home/chenkuichen/app/jcv-podcast/.tmp')) as directory:
    env = dict(os.environ, TMPDIR=directory, TMP=directory, TEMP=directory)
    proc = subprocess.run(['/usr/bin/python3', '-I', '-B', str(source)],
                          cwd=wt, env=env, capture_output=True, timeout=120)
    raw = proc.stdout + proc.stderr
    (out/'CI-synthetic-temp-root-before.log').write_bytes(raw)
    receipt = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
               'uid': os.getuid(), 'gid': os.getgid(), 'TMPDIR': directory,
               'exit': proc.returncode, 'seconds': round(time.monotonic()-started, 3),
               'sourceSha256': before,
               'sourceStable': before == hashlib.sha256(source.read_bytes()).hexdigest(),
               'scopeFailureCount': raw.count(b'Refused: SYNTHETIC_OWNER_SCOPE'),
               'rawLogSha256': hashlib.sha256(raw).hexdigest(),
               'scope': 'same private non-/tmp TMPDIR cause; local owner not native CI UID995'}
(out/'CI-synthetic-temp-root-before.json').write_text(json.dumps(receipt, indent=2)+'\n')
print(json.dumps(receipt))
assert proc.returncode == 1 and receipt['scopeFailureCount'] == 3 and receipt['sourceStable']
