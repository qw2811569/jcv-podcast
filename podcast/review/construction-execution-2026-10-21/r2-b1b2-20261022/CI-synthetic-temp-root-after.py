"""Execute the delivered one-file candidate without changing the CI-frozen tree."""
from pathlib import Path
import datetime
import hashlib
import json
import os
import re
import subprocess
import tempfile
import time

root = Path('/home/chenkuichen/app/jcv-podcast')
out = Path(__file__).resolve().parent
wt = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
delivery = out/'cloud-CI-synthetic-temp-e45d84d/raw/ci-synthetic-temp/after/scripts/friday-operator/run-checks.py'
raw = delivery.read_bytes()
assert hashlib.sha256(raw).hexdigest() == '4b41572ed27104b9956a5c9d3d607126b1de9a4bf8e803a02450685260f2e7b6'
assert os.getuid() == 1001 and os.getgid() == 1002
freeze = json.loads((out/'second-source-freeze.json').read_bytes())
original = wt/'scripts/friday-operator'
source = json.loads((original/'SOURCE.json').read_bytes())
before = {name: hashlib.sha256((original/name).read_bytes()).hexdigest() for name in freeze['source']}
assert before == freeze['source']
started = time.monotonic()
with tempfile.TemporaryDirectory(prefix='ci-synthetic-after-', dir=root/'.tmp') as directory:
    work = Path(directory)
    target = work/'scripts/friday-operator'
    target.mkdir(parents=True)
    (target/'run-checks.py').write_bytes(raw)
    (target/'SOURCE.json').write_bytes((original/'SOURCE.json').read_bytes())
    for row in source['files']:
        data = (original/'source'/row['path']).read_bytes()
        assert len(data) == row['bytes'] and hashlib.sha256(data).hexdigest() == row['sha256']
        path = target/'source'/row['path']
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    inherited = work/'job-tmp'
    inherited.mkdir(mode=0o700)
    (inherited/'sentinel').write_bytes(b'owned external TMPDIR must stay untouched\n')
    sentinel = hashlib.sha256((inherited/'sentinel').read_bytes()).hexdigest()
    env = dict(os.environ, TMPDIR=str(inherited), TMP=str(inherited), TEMP=str(inherited))
    argv = ['/usr/bin/python3', '-I', '-B', str(target/'run-checks.py')]
    proc = subprocess.run(argv, cwd=work, env=env, capture_output=True, timeout=240)
    log = proc.stdout + proc.stderr
    (out/'CI-synthetic-temp-root-after.log').write_bytes(log)
    metrics = re.findall(rb'Ran (\d+) tests? in [0-9.]+s\s+OK', log)
    untouched = sorted(p.name for p in inherited.iterdir()) == ['sentinel'] and hashlib.sha256((inherited/'sentinel').read_bytes()).hexdigest() == sentinel
    stable28 = all(hashlib.sha256((target/'source'/row['path']).read_bytes()).hexdigest() == row['sha256'] for row in source['files'])
    receipt = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
               'uid': os.getuid(), 'gid': os.getgid(), 'argv': argv,
               'inheritedTMPDIR': str(inherited), 'exit': proc.returncode,
               'seconds': round(time.monotonic()-started, 3),
               'pythonCounts': [int(n) for n in metrics], 'skip': log.count(b'skipped='),
               'inheritedTempSentinelUntouched': untouched, 'source28Exact': stable28,
               'native6Stable': before == {n: hashlib.sha256((original/n).read_bytes()).hexdigest() for n in before},
               'sourceAfterSha256': hashlib.sha256(raw).hexdigest(),
               'rawLogSha256': hashlib.sha256(log).hexdigest(),
               'scope': 'actual local owner whole synthetic command; private candidate only, not same-tree CI or native release'}
(out/'CI-synthetic-temp-root-after.json').write_text(json.dumps(receipt, indent=2)+'\n')
print(json.dumps(receipt))
assert proc.returncode == 0 and receipt['pythonCounts'] == [71, 5, 3]
assert receipt['skip'] == 0 and untouched and stable28 and receipt['native6Stable']
