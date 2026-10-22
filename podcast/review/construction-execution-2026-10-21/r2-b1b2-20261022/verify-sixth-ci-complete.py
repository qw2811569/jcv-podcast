"""Assemble actual terminal CI evidence and invoke the unchanged root-owned CI consumer.

This does not install host policy, invoke native_entry.main, create a baseline,
or authorize a NativeSession. Missing/failed jobs never produce acceptance.
"""
from pathlib import Path
import datetime
import hashlib
import json
import subprocess

BASE = Path(__file__).resolve().parent
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
HEAD = 'ee1f967dab3a0c369d6616fac52178a30d437eaf'
JOBS = (119916335684, 119916334984, 119916335388, 119916335004)
RUNS = (39805166224, 39805166319)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def main():
    folders = []
    for job in JOBS:
        parent = BASE/'CI-sixth-ee1f967'/str(job)
        matches = sorted(parent.glob('*/root-audit.json')) if parent.exists() else []
        if not matches:
            print(json.dumps({'status': 'WAITING_VERIFIED_JOB', 'job': job, 'accepted': False}))
            return
        audit = json.loads(matches[-1].read_bytes())
        assert audit['status'] == 'PASS_ACTUAL_JOB_CHECKOUT_TREE_CONSUMER'
        assert audit['jobId'] == job and audit['head'] == HEAD
        folders.append(matches[-1].parent)
    run_data = []
    for run in RUNS:
        result = subprocess.run(['gh', 'api', 'repos/qw2811569/jcv-podcast/actions/runs/'+str(run)],
                                capture_output=True, timeout=45)
        assert result.returncode == 0, 'native final run API failed'
        doc = json.loads(result.stdout)
        assert doc['id'] == run and doc['head_sha'] == HEAD
        assert doc['status'] == 'completed' and doc['conclusion'] == 'success'
        run_data.append(result.stdout.decode())
    source = json.loads((BASE/'source-export-ee1f967dab3a/tree-rows.json').read_bytes())
    assert source['head'] == HEAD
    bootstrap = json.loads((BASE/'staging-frozen-artifact-ee1f967/friday-bootstrap.json').read_bytes())
    files = []

    def add(path, destination, expected=None):
        raw = path.read_bytes()
        digest = sha(raw)
        assert expected is None or digest == expected
        files.append({'source': str(path), 'destination': destination,
                      'bytes': len(raw), 'sha256': digest})

    for row in bootstrap['files']:
        add(WT/'scripts/friday-operator'/row['path'], 'native/'+row['path'], row['sha256'])
    for number, folder in enumerate(folders):
        for name in ('job.json', 'checkout.json', 'tree.json', 'job.log'):
            add(folder/name, 'vault/job-'+str(number)+'/'+name)
    for name in ('podcast-ci.yml', 'friday-operator-ci.yml'):
        row = next(r for r in source['rows'] if r['path'] == '.github/workflows/'+name)
        add(WT/'.github/workflows'/name, 'vault/'+name, row['sha256'])
    add(BASE/'source-export-ee1f967dab3a/tree-rows.json', 'vault/source.json')
    packet = {'head': HEAD, 'tree': source['tree'], 'files': files, 'runs': run_data}
    # Fixed inline program is privileged; all imported code is copied into new
    # root custody only after its frozen SHA and regular-file witness match.
    program = r'''
from pathlib import Path,PurePosixPath
import datetime,hashlib,importlib.util,json,os,re,stat,sys,uuid
p=json.load(sys.stdin)
base=Path('/var/lib/jcv-podcast-ci-proof');base.mkdir(mode=0o700,exist_ok=True)
for item in (Path('/var'),Path('/var/lib'),base):
 s=item.lstat();assert stat.S_ISDIR(s.st_mode) and s.st_uid==0 and not s.st_mode&0o022
root=base/('ee1f967-'+uuid.uuid4().hex);root.mkdir(mode=0o700)
for row in p['files']:
 rel=PurePosixPath(row['destination']);assert not rel.is_absolute() and '..' not in rel.parts
 assert rel.parts[0] in ('native','vault')
 source=Path(row['source'])
 assert str(source).startswith(('/home/chenkuichen/app/jcv-podcast/','/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022/'))
 fd=os.open(source,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK|os.O_CLOEXEC)
 try:
  before=os.fstat(fd);assert stat.S_ISREG(before.st_mode) and before.st_size==row['bytes']<=67108864
  chunks=[];left=before.st_size
  while left:
   block=os.read(fd,min(left,1048576));assert block;chunks.append(block);left-=len(block)
  data=b''.join(chunks);after=os.fstat(fd)
  assert (before.st_dev,before.st_ino,before.st_size,before.st_mtime_ns,before.st_ctime_ns)==(after.st_dev,after.st_ino,after.st_size,after.st_mtime_ns,after.st_ctime_ns)
  assert hashlib.sha256(data).hexdigest()==row['sha256']
 finally:os.close(fd)
 target=root/rel;target.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
 fd=os.open(target,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
 with os.fdopen(fd,'wb') as stream:stream.write(data);stream.flush();os.fsync(stream.fileno())
vault=root/'vault'
for number,raw in enumerate(p['runs']):(vault/('run-'+str(number)+'.json')).write_text(raw)
def load(name):
 spec=importlib.util.spec_from_file_location('ci_only_'+name,root/'native'/('native_'+name+'.py'))
 value=importlib.util.module_from_spec(spec);spec.loader.exec_module(value);return value
adapter,trust=load('adapter'),load('trust');contracts=adapter._contracts()
def ref(path):
 raw=path.read_bytes();return {'path':str(path),'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}
jobs=[json.loads((vault/('job-'+str(n))/'job.json').read_bytes()) for n in range(4)]
logs=[(vault/('job-'+str(n))/'job.log').read_text() for n in range(4)]
normalized=[trust._log_lines(log,job,contracts) for log,job in zip(logs,jobs)]
joined='\n'.join(line for lines in normalized for line in lines)
python=re.findall(r'(?m)^Ran (\d+) tests? in [0-9.]+s\n(?:\n)?(OK(?: \(skipped=\d+\))?)\s*$',joined)
skips=[line for line in joined.splitlines() if re.search(r'#\s*SKIP\b',line,re.I)]
ci={'runRefs':[ref(vault/('run-'+str(n)+'.json')) for n in range(2)],
 'jobRefs':[ref(vault/('job-'+str(n))/'job.json') for n in range(4)],
 'checkoutRefs':[ref(vault/('job-'+str(n))/'checkout.json') for n in range(4)],
 'treeRefs':[ref(vault/('job-'+str(n))/'tree.json') for n in range(4)],
 'logRefs':[ref(vault/('job-'+str(n))/'job.log') for n in range(4)],
 'workflowRefs':[ref(vault/name) for name in ('podcast-ci.yml','friday-operator-ci.yml')],
 'requiredJobs':sorted(trust.REQUIRED_JOBS),'requiredCommands':sorted(trust.REQUIRED_COMMANDS),
 'pythonCounts':[int(n) for n,ok in python],
 'allowedSkipCase':trust.ALLOWED_SKIP if skips else None}
source=json.loads((vault/'source.json').read_bytes());observed={}
(vault/'ci.json').write_text(json.dumps(ci,ensure_ascii=False,indent=2)+'\n')
trust._verify_ci(ci,vault,contracts,observed,source)
result={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'PASS_UNCHANGED_NATIVE_TRUST_CI_CONSUMER',
 'head':p['head'],'tree':p['tree'],'vault':str(vault),'ciRef':ref(vault/'ci.json'),
 'observedRefs':len(observed),'jobs':[j['id'] for j in jobs],'pythonCounts':ci['pythonCounts'],
 'allowedSkipCase':ci['allowedSkipCase'],'all4SameTreeCIValidated':True,
 'scope':'CI-only pure validator; no native host policy or NativeSession on development',
 'nativeOrStagingOrFormalAccepted':False}
(root/'receipt.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(result,ensure_ascii=False))
'''
    out = BASE/'CI-sixth-native-consumer'
    out.mkdir(exist_ok=False)
    (out/'input-packet.json').write_text(json.dumps(packet,ensure_ascii=False,indent=2)+'\n')
    result = subprocess.run(['sudo', '-n', '/usr/bin/python3', '-I', '-B', '-c', program],
                            input=json.dumps(packet).encode(), capture_output=True, timeout=180)
    (out/'stdout.log').write_bytes(result.stdout)
    (out/'stderr.log').write_bytes(result.stderr)
    if result.returncode:
        print(result.stderr.decode(errors='replace')[-3000:])
        raise SystemExit(result.returncode)
    receipt = json.loads(result.stdout)
    (out/'root-receipt.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps(receipt,ensure_ascii=False))


if __name__ == '__main__':
    main()
