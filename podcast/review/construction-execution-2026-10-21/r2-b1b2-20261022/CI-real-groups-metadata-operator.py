"""P3-only reviewed metadata CAS; no apply before an all-lane idle window."""
from pathlib import Path
import argparse
import base64
import datetime
import fcntl
import hashlib
import importlib.util
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

OUT = Path(__file__).resolve().parent
ROOT = Path('/home/chenkuichen/app/jcv-podcast')
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
CONTROL = Path('/home/chenkuichen/.local/share/jcv-ci-control')
WITNESS = ROOT/'podcast/review/formal-cutover-2026-10-15/ci-per-repo-evidence/witness.py'
PRIVATE = Path('/var/lib/jcv-podcast-ci-maintenance')
ACCOUNT = 'joyce.lee@cctech-support.com'
PROJECT, ZONE, VM, INSTANCE = 'jcv-code-dev-20261005', 'asia-east1-b', 'jcv-ci-1', '955611109486997079'
UNIT, KEY = 'jcv-p3-ci-runner.service', 'p3-parallel-bundle'
OLD = 'c9feaf5b998c3b7832021782591cc458b8e14e0db8c688477118786e5e07de47'
NEW = 'f604009b2473c477d8725f285dd3f05f40b163128b887577347f00c74d24a47e'
CANDIDATE = OUT/'cloud-CI-real-groups-1600818/raw/ci-real-clear-groups/jcv-p3-ci-runner.service.rootorder'
MEMBERS = {'p3-guest.py', 'p3-register.sh', 'p3-install.sh', 'p3-network.sh', UNIT,
           'jcv-p3-ci-network.service', 'jcv-p3-ci-control.service', 'jcvextras.slice'}
OLD_EXEC = b'ExecStart=/opt/jcv-p3-ci/runner/bin/Runner.Listener run --once\n'
NEW_EXEC = b'ExecStart=!/usr/bin/setpriv --reuid=jcvp3ci --regid=jcvp3ci --clear-groups --inh-caps=-all --ambient-caps=-all --bounding-set=-all --no-new-privs -- /opt/jcv-p3-ci/runner/bin/Runner.Listener run --once\n'


def need(condition, message):
    if not condition:
        raise RuntimeError(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def cloud(operation):
    result = subprocess.run(['gcloud', 'compute', 'instances', operation, VM,
        '--account='+ACCOUNT, '--project='+PROJECT, '--zone='+ZONE, '--format=json', '--quiet'],
        capture_output=True, timeout=180 if operation == 'stop' else 45)
    need(result.returncode == 0, 'native gcloud '+operation+' failed; no credential output')
    return json.loads(result.stdout)


def describe():
    vm = cloud('describe')
    need(str(vm.get('id')) == INSTANCE and vm.get('name') == VM and
         vm.get('selfLink', '').startswith('https://www.googleapis.com/compute/v1/projects/'+PROJECT+'/') and
         vm.get('machineType', '').endswith('/t2d-standard-8') and not vm.get('serviceAccounts'),
         'native CI VM identity/profile drift')
    need(vm['status'] in ('RUNNING', 'TERMINATED'), 'CI VM transitioning')
    rows = vm['metadata']['items']
    metadata = {row['key']: row['value'] for row in rows}
    need(len(metadata) == len(rows), 'duplicate metadata keys')
    return vm, metadata


def packet(before, candidate):
    need(sha(candidate) == NEW, 'candidate unit differs from reviewed f604')
    bundle = json.loads(before[KEY])
    need(set(bundle) == MEMBERS, 'P3 metadata bundle scope drift')
    original = base64.b64decode(bundle[UNIT], validate=True)
    need(sha(original) == OLD and original.count(OLD_EXEC) == 1 and
         candidate == original.replace(OLD_EXEC, NEW_EXEC), 'unreviewed unit delta')
    updated = {**bundle, UNIT: base64.b64encode(candidate).decode()}
    value = json.dumps(updated, sort_keys=True)
    old_hash, new_hash = sha(before[KEY].encode()), sha(value.encode())
    need(before['startup-script'].count(old_hash) == 1, 'startup P3 hash not unique')
    after = {**before, KEY: value, 'startup-script': before['startup-script'].replace(old_hash, new_hash)}
    need({k for k in before if before[k] != after[k]} == {KEY, 'startup-script'}, 'unowned metadata delta')
    need(all(base64.b64decode(updated[n], validate=True) == base64.b64decode(bundle[n], validate=True)
             for n in MEMBERS-{UNIT}), 'unowned P3 bundle member changed')
    return after


def helpers():
    spec = importlib.util.spec_from_file_location('p3_groups_readonly_witness', WITNESS)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    wake = module.wake()
    need((wake.PROJECT, wake.VM) == (PROJECT, VM), 'controller target drift')
    return module, wake


def quiet(witness, wake, vm, required):
    need(not wake.HOLD.exists(), 'existing CI maintenance hold')
    busy = witness.active_jobs(wake)
    demand = {'p1': wake.demand(), **{lane: module.demand(wake.run) for lane, module in wake.lanes.items()}}
    native = witness.native(wake) if vm['status'] == 'RUNNING' else {}
    need(set(demand) == {'p1', 'p2', 'p3', 'p4'} and
         all(type(value) is list for value in demand.values()), 'all-lane demand coverage unknown')
    need(vm['status'] != 'RUNNING' or set(native) == {'p1', 'p2', 'p3', 'p4'},
         'all-lane native coverage unknown')
    need(all(type(row.get('active')) is bool for row in native.values()), 'native activity unknown')
    idle = not busy and not any(demand.values()) and not any(row['active'] for row in native.values())
    need(not required or idle, 'CI job/demand/listener/cleanup active; no mutation')
    return {'at': now(), 'idle': idle, 'activeJobs': busy, 'demand': demand, 'native': native}


def root_store(value):
    code = '''from pathlib import Path
import datetime,hashlib,json,os,stat,sys,uuid
base=Path('/var/lib/jcv-podcast-ci-maintenance');base.mkdir(mode=0o700,exist_ok=True)
for p in (Path('/var'),Path('/var/lib'),base):
 s=p.lstat();assert stat.S_ISDIR(s.st_mode) and s.st_uid==0 and not s.st_mode&0o022
folder=base/(datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-'+uuid.uuid4().hex[:8]);folder.mkdir(mode=0o700)
raw=sys.stdin.buffer.read();json.loads(raw);p=folder/'prepared.json'
fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
with os.fdopen(fd,'wb') as f:f.write(raw);f.flush();os.fsync(f.fileno())
print(json.dumps({'path':str(p),'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}))'''
    result = subprocess.run(['sudo', '-n', '/usr/bin/python3', '-I', '-B', '-c', code],
        input=json.dumps(value, sort_keys=True, separators=(',', ':')).encode(), capture_output=True, timeout=15)
    need(result.returncode == 0, 'private root-custody store failed')
    return json.loads(result.stdout)


def root_read(path):
    path = Path(path)
    need(path.parent.parent == PRIVATE and path.name == 'prepared.json', 'private prepared path scope')
    code = '''from pathlib import Path
import os,stat,sys
p=Path(sys.argv[1])
for n in reversed((p.parent,*p.parent.parents)):
 s=n.lstat();assert stat.S_ISDIR(s.st_mode) and s.st_uid==0 and not s.st_mode&0o022
fd=os.open(p,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
s=os.fstat(fd);assert stat.S_ISREG(s.st_mode) and s.st_uid==0 and not s.st_mode&0o022 and s.st_size<1048576
raw=os.read(fd,1048577);assert len(raw)==s.st_size;os.close(fd);sys.stdout.buffer.write(raw)'''
    result = subprocess.run(['sudo','-n','/usr/bin/python3','-I','-B','-c',code,str(path)],capture_output=True,timeout=15)
    need(result.returncode == 0, 'private root-custody read failed')
    return result.stdout


def save(name, value):
    with (OUT/name).open('x') as stream:
        json.dump(value, stream, ensure_ascii=False, indent=2)
        stream.write('\n')


def set_metadata(before_vm, values):
    # The service rejects a stale fingerprint; no CLI-side fresh merge can hide drift.
    result = subprocess.run(['gcloud','auth','print-access-token','--account='+ACCOUNT],
                            capture_output=True,timeout=30)
    need(result.returncode == 0, 'host-local OAuth unavailable')
    token = result.stdout.decode().strip()
    url = 'https://compute.googleapis.com/compute/v1/projects/'+PROJECT+'/zones/'+ZONE+'/instances/'+VM+'/setMetadata'
    body = {'fingerprint': before_vm['metadata']['fingerprint'],
            'items': [{'key':k,'value':v} for k,v in values.items()]}
    request = urllib.request.Request(url, data=json.dumps(body).encode(), method='POST',
        headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'})
    with urllib.request.urlopen(request,timeout=45) as response:
        operation = json.load(response)
    need(operation.get('targetLink', '').endswith('/instances/'+VM), 'operation target drift')
    deadline = time.monotonic()+90
    while operation.get('status') != 'DONE':
        need(time.monotonic() < deadline, 'metadata operation timeout; preserve stopped CI')
        time.sleep(1)
        poll = urllib.request.Request(operation['selfLink'],headers={'Authorization':'Bearer '+token})
        with urllib.request.urlopen(poll,timeout=20) as response:
            operation = json.load(response)
    need(not operation.get('error'), 'metadata operation returned error')
    return {k:operation.get(k) for k in ('id','name','status','operationType','targetLink','startTime','endTime')}


def prepare(operator_sha, wake):
    # API-only preparation neither uses the shared serial channel nor claims
    # an idle window. The apply path always takes the original controller lock
    # and freshly proves all lanes/demand quiet before stopping anything.
    vm, before = describe()
    after = packet(before, CANDIDATE.read_bytes())
    external = {str(p):sha(p.read_bytes()) for p in (WITNESS, CONTROL/'wake.py',
        *(wake.SOURCE/name for name in ('p3-wake.py','p3-guest.py','p3-register.sh')))}
    prepared = {'schema':'p3-ci-groups-metadata-prepared/v1','at':now(),
        'instanceId':INSTANCE,'project':PROJECT,'zone':ZONE,'operatorSha256':operator_sha,
        'preparedFingerprint':vm['metadata']['fingerprint'],'before':before,'after':after,
        'candidateUnitSha256':NEW,'externalReadHelperSha256':external}
    ref = root_store(prepared)
    summary = {'at':now(),'status':'READONLY_PREPARED_NOT_APPLIED','preparedRef':ref,
        'operatorSha256':operator_sha,'oldUnitSha256':OLD,'newUnitSha256':NEW,
        'beforeMetadataSha256':{k:sha(v.encode()) for k,v in before.items()},
        'afterMetadataSha256':{k:sha(v.encode()) for k,v in after.items()},
        'ownedKeys':sorted({k for k in before if before[k]!=after[k]}),
        'externalReadHelperSha256':external,
        'activity':{'idle':None,'scope':'not observed during API-only prepare; apply requires fresh locked all-lane proof'},
        'cloudMutation':False}
    save('CI-real-groups-prepared-summary.json',summary)
    print(json.dumps(summary))


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--prepare', action='store_true')
    mode.add_argument('--apply', metavar='ROOT_PREPARED_PATH')
    args = parser.parse_args()
    operator_sha = sha(Path(__file__).read_bytes())
    witness, wake = helpers()
    if args.prepare:
        prepare(operator_sha, wake)
        return
    fd = os.open(CONTROL/'wake.lock', os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC)
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            print(json.dumps({'at':now(),'status':'WAITING_CONTROLLER_LOCK','cloudMutation':False}))
            raise SystemExit(75)
        vm, before = describe()
        candidate = CANDIDATE.read_bytes()
        after = packet(before, candidate)
        activity = quiet(witness, wake, vm, required=bool(args.apply))
        external = {str(p):sha(p.read_bytes()) for p in (WITNESS, CONTROL/'wake.py',
            *(wake.SOURCE/name for name in ('p3-wake.py','p3-guest.py','p3-register.sh')))}
        raw = root_read(args.apply)
        prepared = json.loads(raw)
        review = json.loads((OUT/'CI-real-groups-operator-acceptance.json').read_bytes())
        need(review.get('verdict')=='ACCEPT' and review.get('preparedSha256')==sha(raw) and
             review.get('operatorSha256')==operator_sha and prepared['operatorSha256']==operator_sha,
             'exact packet/operator review absent')
        need({r['provider'] for r in review['reviews']}=={'pi','claude'} and len(review['reviews'])==2 and
             all(sha(Path(r['path']).read_bytes())==r['sha256'] for r in review['reviews']),
             'exact review reports drifted')
        need(prepared['before']==before and prepared['after']==after and
             prepared['externalReadHelperSha256']==external and
             prepared['preparedFingerprint']==vm['metadata']['fingerprint'], 'reviewed preparation drift')
        # Original third-round source must be completely terminal before any host change.
        terminal = json.loads((OUT/'CI-third-round-terminal/root-terminal.json').read_bytes())
        need(terminal.get('allFourTerminal') is True and
             terminal.get('head')=='19d9da8610152a845991db1d6875d6239f261cb4', 'current four jobs not terminal')
        verify_vm, verify_values = describe()
        need(verify_values==before and verify_vm['metadata']['fingerprint']==prepared['preparedFingerprint'],
             'metadata changed immediately before idle stop')
        quiet(witness,wake,verify_vm,required=True)
        save('CI-real-groups-apply-before.json',{'at':now(),'preparedSha256':sha(raw),'activity':activity})
        if vm['status']=='RUNNING':
            operation=cloud('stop')
            save('CI-real-groups-stop-operation.json',operation)
        stopped, values = describe()
        need(stopped['status']=='TERMINATED' and values==before and
             stopped['metadata']['fingerprint']==prepared['preparedFingerprint'],
             'stopped identity/metadata fingerprint drift; no metadata mutation')
        quiet(witness,wake,stopped,required=True)
        try:
            operation = set_metadata(stopped,after)
            save('CI-real-groups-setMetadata-operation.json',operation)
            final, observed = describe()
            need(final['status']=='TERMINATED' and observed==after,'metadata exact readback failed')
        except Exception:
            current, observed = describe()
            if current['status']=='TERMINATED' and observed==after:
                rollback = set_metadata(current,before)
                save('CI-real-groups-rollback-operation.json',rollback)
                restored, values = describe()
                save('CI-real-groups-rollback-readback.json',{'at':now(),'status':restored['status'],'exact':values==before})
            else:
                save('CI-real-groups-preserved-on-error.json',{'at':now(),'status':current['status'],
                    'beforeExact':observed==before,'foreignMetadataPreserved':observed!=before and observed!=after})
            raise
        save('CI-real-groups-apply-receipt.json',{'at':now(),'status':'P3_METADATA_EXACT_WAITING_NATURAL_BOOT',
            'preparedSha256':sha(raw),'operatorSha256':operator_sha,'sourceUnitSha256':NEW,
            'ownedKeys':[KEY,'startup-script'],'allOtherMetadataAndP3MembersExact':True,
            'VMStatus':'TERMINATED','installedOrLoadedOrGroupsProven':False,'fullCIAccepted':False,
            'productionOrStagingTouched':False,'credentialsPersistedOrTransferred':False})
        print('METADATA_EXACT_STOPPED; actual new boot/groups/caps/loaded50/four-job CI still required')
    finally:
        os.close(fd)


if __name__ == '__main__':
    main()
