"""Run only existing private UUID manager components from root-owned copies."""
from pathlib import Path
import datetime
import hashlib
import json
import subprocess

WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
OUT = Path(__file__).resolve().parent
EXPECTED = {
    'native_systemd.py': '20e345f351c9377eb5d4cfdbbfcf18de4963292d6fe09c96d9f988431fc21c89',
    'test_native_unit_reference.py': 'a56d072334bf27cf66e6a5a5df9580d48c5d09d2c3a208efb9634fabb5cb18ed',
    'test_native_unit_load.py': 'c613691bd2eb1be11f8073f7a6a08e40a120490c4e51841f820b0647d91a225a',
    'test_native_retire_activation.py': 'c7eae2a55f7e5fbfb1c0736d2452a7d2baac5c62b51feb2e35a432cda93ace99',
}
ROOT_CODE = r'''
from pathlib import Path
import datetime, hashlib, json, os, stat, subprocess, time
assert os.geteuid() == 0 and os.environ.get('SUDO_UID') == '1001'
source = Path(SOURCE)
expected = EXPECTED
base = Path('/var/lib/jcv-podcast-native-components')
base.mkdir(mode=0o700, exist_ok=True)
for parent in (Path('/var'), Path('/var/lib'), base):
    st = parent.lstat()
    assert stat.S_ISDIR(st.st_mode) and st.st_uid == 0 and not st.st_mode & 0o022
bundle = base / datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S.%fZ')
bundle.mkdir(mode=0o700)
sha = lambda raw: hashlib.sha256(raw).hexdigest()
for name, digest in expected.items():
    raw = (source/name).read_bytes()
    assert sha(raw) == digest
    fd = os.open(bundle/name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400)
    try:
        view = memoryview(raw)
        while view: view = view[os.write(fd, view):]
        os.fsync(fd)
    finally: os.close(fd)
    assert sha((bundle/name).read_bytes()) == digest
rows = []
env = {'PATH':'/usr/bin:/bin','HOME':'/root','LANG':'C.UTF-8','LC_ALL':'C.UTF-8',
       'SUDO_UID':'1001','SUDO_GID':'1002','SUDO_USER':'chenkuichen'}
for filename in ('test_native_unit_reference.py','test_native_unit_load.py','test_native_retire_activation.py'):
    cmd = ['/usr/bin/python3','-I','-B',str(bundle/filename),'NativePrivateTests','-v']
    started = datetime.datetime.now(datetime.timezone.utc).isoformat()
    begin = time.monotonic()
    p = subprocess.run(cmd, cwd='/', env=env, capture_output=True, timeout=90)
    raw = p.stdout + p.stderr
    log = bundle/(filename+'.log')
    log.write_bytes(raw)
    rows.append({'command':cmd,'startedAt':started,'seconds':round(time.monotonic()-begin,3),
                 'exit':p.returncode,'rawLog':raw.decode('utf-8','strict'),'rawSha256':sha(raw)})
assert all(sha((bundle/n).read_bytes()) == h == sha((source/n).read_bytes()) for n,h in expected.items())
proofs = {p.name:json.loads(p.read_bytes()) for p in sorted(bundle.glob('*proof.json'))}
print(json.dumps({'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),
                  'tier':'actual root to owner user-manager private UUID components',
                  'rootOwnedBundle':str(bundle),'source':expected,'sourceStable':True,
                  'rows':rows,'proofs':proofs,'fullNativeSession':False,'formal':False}))
'''
code = ROOT_CODE.replace('source = Path(SOURCE)', 'source = Path('+repr(str(WT/'scripts/friday-operator'))+')')
code = code.replace('expected = EXPECTED', 'expected = '+repr(EXPECTED))
command = ['sudo','-n','/usr/bin/python3','-I','-B','-']
p = subprocess.run(command, input=code.encode(), capture_output=True, timeout=300)
if p.returncode:
    print(p.stderr.decode(errors='replace'))
    raise SystemExit(p.returncode)
record = json.loads(p.stdout)
record['rootCommand'] = command
with (OUT/'final-private-manager-components.json').open('x') as stream:
    json.dump(record, stream, indent=2)
    stream.write('\n')
print(json.dumps({k:v for k,v in record.items() if k not in ('rows','proofs')}
                 | {'tests':[{'command':r['command'],'exit':r['exit'],'seconds':r['seconds'],
                               'rawSha256':r['rawSha256']} for r in record['rows']],
                    'proofFiles':list(record['proofs'])}))
assert all(row['exit'] == 0 for row in record['rows'])
