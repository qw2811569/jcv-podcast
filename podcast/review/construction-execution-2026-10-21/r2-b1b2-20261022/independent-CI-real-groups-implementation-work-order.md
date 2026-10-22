FULL讀指定資料，審兩個相連但分別簽署的窄交付：
(1) SOURCE：c2bd293三個private-after source，before固定19d。unit f604只ExecStart一行，真setpriv groups[]/allcaps0/NNP保留sandbox。operator budget新增真self/MainPID四Uid/Gid、groups/caps/NNP、NeedDaemonReload、v255 ExecStartEx、root binary/fragment==checkout讀回。P3既有guard9案。原Native6/20tests/SOURCE28/closure36/runtime507/M1fastbody/19commands/45+50min不改。Root9PASS、trust51PASS；初次Root私有copy少原fixture造成1ERROR原件保留，補原19d specimen後51PASS。作者consumer正負15案明示bus reply synthetic，而proc/pwd/setpriv真；都不是nativeCI。
(2) METADATA_OPERATOR：實際codeSHA 44bd8be35f3ff5559beb68d0db2b814e8aaa73ea67bd1750dad14796bced69f2；root0700/0600 immutable prepared SHA 851d8a73b33ffe4b412f3fbed92b1b85eee2e5ed93db78ba28aa9e4a487306c1。完整private metadata不提供模型，避免暴露其他repo/SSH資料；審public完整逐key前後SHA、Root精確delta audit、全部operator source、8個離線安全測試/raw、readonly witness helper。Root實際root_read及重新packet核對私有原件與SHA。
API-only prepare沒有宣稱idle。apply必須既有wake.lock NBEX不強解、真allrepo activejobs/demand與4lane native全idle/unknown拒絕、第三輪4jobs終局19d、exact兩份review hashes+prepared+operator+externalhelper+serverfingerprint全對、即前再次describe/quiet才idle stop；TERMINATED exact後freshquiet與官方setMetadata傳原serverfingerprintCAS，412不retrymerge；只P3bundle unit及startup唯一bundlehash換，其餘metadata/7members byteexact。回退只在仍TERMINATED且完整metadata==after，CAS回before；外來修改保留。僅待自然新boot，不提前聲稱installed/groups/CI。SOURCE及host更新都尚未套用。
只列實際blocking，不擴成新框架。兩個獨立verdict：ACCEPT_NARROW_SOURCE_C2BD293 / REVISE；ACCEPT_EXACT_METADATA_OPERATOR_PACKET / REVISE，必含全部3 after sourceSHA、operatorSHA、preparedSHA、f604及保留source/native/正式界線。不碰VM/metadata/Root source/原20tests。你是獨立session014，作者0129的source未接受。請native git fetch c2bd2935abf1a2e40db8ab6b2f8f00d151348a03並FULL讀raw/ci-real-clear-groups-implementation before/after/作者raw報告，獨立核diff與source；可本Cloud focused checks。Root-only操作僅審碼與明示public proof，不宣稱看過私有metadata。報告寫podcast/review/construction-cloud-2026-10-22/independent-CI-real-groups-implementation-review.md並自行commit/push，包含每項exactSHA和實際verdict。

FILE podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/CI-real-groups-metadata-operator.py SHA256 44bd8be35f3ff5559beb68d0db2b814e8aaa73ea67bd1750dad14796bced69f2
```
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

```


FILE podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/CI-real-groups-prepared-summary.json SHA256 9646fb4bf2067b2c9f3b01eba0ed24613d380f300fdf40785487d245e075d0fa
```
{
  "at": "2026-10-22T11:54:18.255540+00:00",
  "status": "READONLY_PREPARED_NOT_APPLIED",
  "preparedRef": {
    "path": "/var/lib/jcv-podcast-ci-maintenance/20261022T115418Z-e2db973c/prepared.json",
    "bytes": 306031,
    "sha256": "851d8a73b33ffe4b412f3fbed92b1b85eee2e5ed93db78ba28aa9e4a487306c1"
  },
  "operatorSha256": "44bd8be35f3ff5559beb68d0db2b814e8aaa73ea67bd1750dad14796bced69f2",
  "oldUnitSha256": "c9feaf5b998c3b7832021782591cc458b8e14e0db8c688477118786e5e07de47",
  "newUnitSha256": "f604009b2473c477d8725f285dd3f05f40b163128b887577347f00c74d24a47e",
  "beforeMetadataSha256": {
    "block-project-ssh-keys": "dfe88090c5ed7ac2f32571f0fc822fda4d8cd281fc7138c7cd6db656f6e2d081",
    "ci-control-update": "70ecfe7e01db7631ba261261f103ba5ae2c9d7291d44aeab29555b371088a19b",
    "ci-payload": "a2c01bb2671941706b66e3948e494f9365586667aa4dc37547c148a549bee2f7",
    "ci-payload-sha": "f408d22b46a0b7d9d3e69b07b29da8f182235a9dbc3990c65a8236846bb5661f",
    "enable-oslogin": "4e523a5ae5b4636c75901b79fafbd3912e41dc7987414e688b09d4b436ff22b3",
    "p2-parallel-bundle": "caf0234dba2a55ce927d85d5c522e540968633517707ffdc58c935953d2cc700",
    "p3-parallel-bundle": "82214ed11331f4affae73b03492bf711154192e524799e5819b7c7f4a970d0bd",
    "p4-ci-bundle": "836c657c2fd761816e7e3278fe489b88931c105e66efee7d200b20d574b8082f",
    "p4-parallel-bundle": "ee651999b440964f2dd1381b366ab8bf5d2d4698bdc0a56d802b16ca86c6ae9c",
    "serial-port-enable": "dfe88090c5ed7ac2f32571f0fc822fda4d8cd281fc7138c7cd6db656f6e2d081",
    "ssh-keys": "622624e9bcc63115d7f59941386fa83ea37c00c839cbf97e0eded9274e6ac3bc",
    "startup-script": "29f099da2865c569179eb8cf0c1e81d3fab336a8de975b021fe120ee2cb18ee0"
  },
  "afterMetadataSha256": {
    "block-project-ssh-keys": "dfe88090c5ed7ac2f32571f0fc822fda4d8cd281fc7138c7cd6db656f6e2d081",
    "ci-control-update": "70ecfe7e01db7631ba261261f103ba5ae2c9d7291d44aeab29555b371088a19b",
    "ci-payload": "a2c01bb2671941706b66e3948e494f9365586667aa4dc37547c148a549bee2f7",
    "ci-payload-sha": "f408d22b46a0b7d9d3e69b07b29da8f182235a9dbc3990c65a8236846bb5661f",
    "enable-oslogin": "4e523a5ae5b4636c75901b79fafbd3912e41dc7987414e688b09d4b436ff22b3",
    "p2-parallel-bundle": "caf0234dba2a55ce927d85d5c522e540968633517707ffdc58c935953d2cc700",
    "p3-parallel-bundle": "99a63c11adb36bee6fc4cbbc2756c56772b09303e642a21313a344f155c97809",
    "p4-ci-bundle": "836c657c2fd761816e7e3278fe489b88931c105e66efee7d200b20d574b8082f",
    "p4-parallel-bundle": "ee651999b440964f2dd1381b366ab8bf5d2d4698bdc0a56d802b16ca86c6ae9c",
    "serial-port-enable": "dfe88090c5ed7ac2f32571f0fc822fda4d8cd281fc7138c7cd6db656f6e2d081",
    "ssh-keys": "622624e9bcc63115d7f59941386fa83ea37c00c839cbf97e0eded9274e6ac3bc",
    "startup-script": "624f36d6f1e7d3373c5057fd4e4fa9886cbefd11805fbef68bd3e35574c81b22"
  },
  "ownedKeys": [
    "p3-parallel-bundle",
    "startup-script"
  ],
  "externalReadHelperSha256": {
    "/home/chenkuichen/app/jcv-podcast/podcast/review/formal-cutover-2026-10-15/ci-per-repo-evidence/witness.py": "d9c74f7c940af92fb13074d9f85f5049bd50fae8d4891a3dd5d31ef007893823",
    "/home/chenkuichen/.local/share/jcv-ci-control/wake.py": "7c3c45fc30c92466c8e824f6735bbada57621188aa124a1bb8d1041d5c8207ec",
    "/home/chenkuichen/.local/share/jcv-ci-control/per-repo-20261017-g1/p3-wake.py": "a7add3d632396e9edfa25eae0f5a1e6288c15201f2afc55a7b3b5f564b681101",
    "/home/chenkuichen/.local/share/jcv-ci-control/per-repo-20261017-g1/p3-guest.py": "6ecf1c62e0d97b78d1e8cf5aa72eddd6c2ce98b34f8fcc06d2ff41cc2837f7fb",
    "/home/chenkuichen/.local/share/jcv-ci-control/per-repo-20261017-g1/p3-register.sh": "e0b6451b1975b4d754764ff18c161e035a91f5ffe5bf82b30b2c5d36e67b734f"
  },
  "activity": {
    "idle": null,
    "scope": "not observed during API-only prepare; apply requires fresh locked all-lane proof"
  },
  "cloudMutation": false
}

```


FILE podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/CI-real-groups-exact-packet-audit.json SHA256 420701b2265f0fc975612d7126533bf15932facdd84c64112adbd494c43e75b8
```
{
  "at": "2026-10-22T11:55:38.687215+00:00",
  "preparedRef": {
    "path": "/var/lib/jcv-podcast-ci-maintenance/20261022T115418Z-e2db973c/prepared.json",
    "bytes": 306031,
    "sha256": "851d8a73b33ffe4b412f3fbed92b1b85eee2e5ed93db78ba28aa9e4a487306c1"
  },
  "operatorSha256": "44bd8be35f3ff5559beb68d0db2b814e8aaa73ea67bd1750dad14796bced69f2",
  "candidateUnitSha256": "f604009b2473c477d8725f285dd3f05f40b163128b887577347f00c74d24a47e",
  "oldUnitSha256": "c9feaf5b998c3b7832021782591cc458b8e14e0db8c688477118786e5e07de47",
  "metadataKeysChanged": [
    "p3-parallel-bundle",
    "startup-script"
  ],
  "allOtherMetadataBytesExact": true,
  "P3BundleMembers": [
    {
      "path": "jcv-p3-ci-control.service",
      "beforeSha256": "c7747c3f103376420bcfb7fe949c2dd3f0d01b19cd38c4d39cabd483ae373f47",
      "afterSha256": "c7747c3f103376420bcfb7fe949c2dd3f0d01b19cd38c4d39cabd483ae373f47"
    },
    {
      "path": "jcv-p3-ci-network.service",
      "beforeSha256": "3048c047f3b73683b13ab2b49af2f2aeed05cd07db1e1217f690e873a5836b1d",
      "afterSha256": "3048c047f3b73683b13ab2b49af2f2aeed05cd07db1e1217f690e873a5836b1d"
    },
    {
      "path": "jcv-p3-ci-runner.service",
      "beforeSha256": "c9feaf5b998c3b7832021782591cc458b8e14e0db8c688477118786e5e07de47",
      "afterSha256": "f604009b2473c477d8725f285dd3f05f40b163128b887577347f00c74d24a47e"
    },
    {
      "path": "jcvextras.slice",
      "beforeSha256": "f30b1da3ea7966e8fdd48c057af2aa9c5346034137c3a6d79808a9be35148f49",
      "afterSha256": "f30b1da3ea7966e8fdd48c057af2aa9c5346034137c3a6d79808a9be35148f49"
    },
    {
      "path": "p3-guest.py",
      "beforeSha256": "6ecf1c62e0d97b78d1e8cf5aa72eddd6c2ce98b34f8fcc06d2ff41cc2837f7fb",
      "afterSha256": "6ecf1c62e0d97b78d1e8cf5aa72eddd6c2ce98b34f8fcc06d2ff41cc2837f7fb"
    },
    {
      "path": "p3-install.sh",
      "beforeSha256": "13ecc49013c95cef08551c573e20824f7e53e489cb98d4f3eb699ebc25dd1fa3",
      "afterSha256": "13ecc49013c95cef08551c573e20824f7e53e489cb98d4f3eb699ebc25dd1fa3"
    },
    {
      "path": "p3-network.sh",
      "beforeSha256": "a36cb4181007e8d9785413c4535006543a261632d11a143900a7d3f0780cb610",
      "afterSha256": "a36cb4181007e8d9785413c4535006543a261632d11a143900a7d3f0780cb610"
    },
    {
      "path": "p3-register.sh",
      "beforeSha256": "e0b6451b1975b4d754764ff18c161e035a91f5ffe5bf82b30b2c5d36e67b734f",
      "afterSha256": "e0b6451b1975b4d754764ff18c161e035a91f5ffe5bf82b30b2c5d36e67b734f"
    }
  ],
  "startupDelta": "exactly one old P3 bundle SHA replaced by new P3 bundle SHA",
  "unitDelta": {
    "before": "ExecStart=/opt/jcv-p3-ci/runner/bin/Runner.Listener run --once",
    "after": "ExecStart=!/usr/bin/setpriv --reuid=jcvp3ci --regid=jcvp3ci --clear-groups --inh-caps=-all --ambient-caps=-all --bounding-set=-all --no-new-privs -- /opt/jcv-p3-ci/runner/bin/Runner.Listener run --once"
  },
  "rootCustodyStat": [
    {
      "path": "/var/lib/jcv-podcast-ci-maintenance",
      "uid": 0,
      "mode": "0o700"
    },
    {
      "path": "/var/lib/jcv-podcast-ci-maintenance/20261022T115418Z-e2db973c",
      "uid": 0,
      "mode": "0o700"
    },
    {
      "path": "/var/lib/jcv-podcast-ci-maintenance/20261022T115418Z-e2db973c/prepared.json",
      "uid": 0,
      "mode": "0o600"
    }
  ],
  "cloudMutation": false,
  "allLaneIdleProven": false,
  "installedLoadedGroupsProven": false
}

```


FILE podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/CI-real-groups-metadata-safety-tests.py SHA256 bf6895a05aa906866232d9e7f7fac8ed01702c1bf37d983dc4e6c1ce63ffb64a
```
"""Offline refusal/rollback tests; cloud calls are mocked, metadata stays in memory."""
import base64
import contextlib
import copy
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import types
import unittest
from unittest.mock import patch
import urllib.error

BASE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('groups_operator', BASE/'CI-real-groups-metadata-operator.py')
op = importlib.util.module_from_spec(spec)
spec.loader.exec_module(op)


class MetadataSafety(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        ref = json.loads((BASE/'CI-real-groups-prepared-summary.json').read_bytes())['preparedRef']
        raw = op.root_read(ref['path'])
        assert op.sha(raw) == ref['sha256']
        cls.before = json.loads(raw)['before']
        cls.candidate = op.CANDIDATE.read_bytes()

    def test_packet_preserves_foreign_metadata_and_other_seven_members(self):
        before = {**self.before, 'foreign-owner': 'untouched'}
        after = op.packet(before, self.candidate)
        self.assertEqual({k for k in before if before[k] != after[k]}, {op.KEY, 'startup-script'})
        self.assertEqual(after['foreign-owner'], 'untouched')
        old, new = (json.loads(m[op.KEY]) for m in (before, after))
        for name in op.MEMBERS-{op.UNIT}:
            self.assertEqual(base64.b64decode(old[name]), base64.b64decode(new[name]))

    def test_packet_rejects_unit_bundle_and_startup_drift(self):
        variants = []
        bad = copy.deepcopy(self.before)
        bundle = json.loads(bad[op.KEY]); bundle['foreign-file'] = 'eA=='
        bad[op.KEY] = json.dumps(bundle); variants.append(bad)
        bad = copy.deepcopy(self.before)
        bundle = json.loads(bad[op.KEY]); bundle[op.UNIT] = base64.b64encode(b'foreign unit').decode()
        bad[op.KEY] = json.dumps(bundle); variants.append(bad)
        oldhash = op.sha(self.before[op.KEY].encode())
        for count in (0, 2):
            bad = copy.deepcopy(self.before); bad['startup-script'] = oldhash*count
            variants.append(bad)
        for i, before in enumerate(variants):
            with self.subTest(i=i), self.assertRaises(RuntimeError):
                op.packet(before, self.candidate)
        with self.assertRaisesRegex(RuntimeError, 'candidate'):
            op.packet(self.before, self.candidate+b'\n')

    def exercise(self, fault=None):
        with tempfile.TemporaryDirectory(prefix='p3-cas-offline-') as tmp:
            root = Path(tmp); control = root/'controller'; control.mkdir()
            (control/'wake.lock').touch(); (control/'wake.py').write_text('offline fixture\n')
            witness_file = root/'witness.py'; witness_file.write_text('offline fixture\n')
            source = root/'source'; source.mkdir()
            for name in ('p3-wake.py', 'p3-guest.py', 'p3-register.sh'):
                (source/name).write_text('offline fixture\n')
            lanes = {name: types.SimpleNamespace(demand=lambda run: []) for name in ('p2','p3','p4')}
            wake = types.SimpleNamespace(HOLD=root/'absent-hold', demand=lambda: [], lanes=lanes,
                                         run=None, SOURCE=source)
            states = {name: {'active': False} for name in ('p1','p2','p3','p4')}
            witness = types.SimpleNamespace(active_jobs=lambda w: [], native=lambda w: states)
            if fault == 'busy': witness.active_jobs = lambda w: [{'jobId': 1}]
            if fault == 'demand': wake.demand = lambda: [{'jobId': 1}]
            if fault == 'unknown-demand': wake.demand = lambda: None
            if fault == 'missing-native': states.pop('p2')
            if fault == 'active-native': states['p4']['active'] = True
            if fault == 'unknown-native': states['p2']['active'] = None
            if fault == 'native-error':
                def unavailable(w): raise OSError('offline injected transport failure')
                witness.native = unavailable
            before = copy.deepcopy(self.before); after = op.packet(before, self.candidate)
            vm = {'status':'RUNNING', 'metadata':{'fingerprint':'server-before'}}
            stopped = {'status':'TERMINATED', 'metadata':{'fingerprint':'server-before'}}
            final = {'status':'TERMINATED', 'metadata':{'fingerprint':'server-after'}}
            external = {str(p):op.sha(p.read_bytes()) for p in (witness_file, control/'wake.py',
                        *(source/n for n in ('p3-wake.py','p3-guest.py','p3-register.sh')))}
            operator_sha = op.sha(Path(op.__file__).read_bytes())
            prepared = {'operatorSha256':operator_sha, 'before':before, 'after':after,
                        'preparedFingerprint':'server-before', 'externalReadHelperSha256':external}
            raw = json.dumps(prepared).encode()
            reports = []
            for name in ('pi','claude'):
                path = root/(name+'.md'); path.write_text('OFFLINE TEST REPORT ONLY\n')
                reports.append({'provider':name,'path':str(path),'sha256':op.sha(path.read_bytes())})
            review = {'verdict':'ACCEPT', 'operatorSha256':operator_sha,
                      'preparedSha256':op.sha(raw), 'reviews':reports}
            if fault == 'wrong-review': review['preparedSha256'] = '0'*64
            if fault != 'missing-review':
                (root/'CI-real-groups-operator-acceptance.json').write_text(json.dumps(review))
            terminal = root/'CI-third-round-terminal'; terminal.mkdir()
            (terminal/'root-terminal.json').write_text(json.dumps({'allFourTerminal':fault!='nonterminal',
                'head':'19d9da8610152a845991db1d6875d6239f261cb4'}))
            described = [(vm,before),(vm,before),(stopped,before),(final,after)]
            if fault == 'fingerprint-drift':
                described[1] = ({'status':'RUNNING','metadata':{'fingerprint':'foreign'}},before)
            error = urllib.error.HTTPError('https://offline.invalid',412,'stale fingerprint',{},None)
            if fault == 'stale-412': described[3] = (stopped,before)
            if fault == 'foreign-after-error': described[3] = (final,{**after,'foreign':'preserve'})
            if fault == 'rollback': described.append((stopped,before))
            mutations = []
            def metadata(vm, values):
                mutations.append(copy.deepcopy(values))
                if len(mutations)==1 and fault in ('stale-412','foreign-after-error','rollback'):
                    raise error
                return {'status':'DONE'}
            saved = {}; caught = None
            with contextlib.ExitStack() as stack:
                for name, value in (('OUT',root),('CONTROL',control),('WITNESS',witness_file)):
                    stack.enter_context(patch.object(op,name,value))
                stack.enter_context(patch.object(op,'helpers',return_value=(witness,wake)))
                stack.enter_context(patch.object(op,'describe',side_effect=described))
                stack.enter_context(patch.object(op,'root_read',return_value=raw))
                cloud = stack.enter_context(patch.object(op,'cloud',return_value={'status':'DONE'}))
                stack.enter_context(patch.object(op,'set_metadata',side_effect=metadata))
                stack.enter_context(patch.object(op,'save',side_effect=lambda n,v:saved.update({n:v})))
                stack.enter_context(patch('sys.argv',['offline','--apply','/OFFLINE/prepared.json']))
                stack.enter_context(contextlib.redirect_stdout(io.StringIO()))
                try: op.main()
                except Exception as exc: caught = type(exc).__name__
                calls = cloud.call_args_list
            return caught, calls, mutations, saved

    def test_positive_applies_once_then_leaves_ci_stopped(self):
        error,calls,mutations,saved = self.exercise()
        self.assertIsNone(error); self.assertEqual([c.args for c in calls],[('stop',)])
        self.assertEqual(len(mutations),1)
        receipt=saved['CI-real-groups-apply-receipt.json']
        self.assertEqual(receipt['VMStatus'],'TERMINATED')
        self.assertFalse(receipt['installedOrLoadedOrGroupsProven'])

    def test_all_activity_review_terminal_and_drift_refusals_precede_stop(self):
        for fault in ('busy','demand','unknown-demand','missing-native','active-native','unknown-native',
                      'native-error','missing-review','wrong-review','nonterminal','fingerprint-drift'):
            with self.subTest(fault=fault):
                error,calls,mutations,saved = self.exercise(fault)
                self.assertIsNotNone(error); self.assertEqual(calls,[]); self.assertEqual(mutations,[])

    def test_stale_server_412_is_not_retried_or_merged(self):
        error,calls,mutations,saved = self.exercise('stale-412')
        self.assertEqual(error,'HTTPError'); self.assertEqual(len(mutations),1)
        self.assertIn('CI-real-groups-preserved-on-error.json',saved)

    def test_foreign_metadata_after_failure_is_preserved(self):
        error,calls,mutations,saved = self.exercise('foreign-after-error')
        self.assertEqual(error,'HTTPError'); self.assertEqual(len(mutations),1)
        self.assertTrue(saved['CI-real-groups-preserved-on-error.json']['foreignMetadataPreserved'])

    def test_rollback_only_when_failed_write_matches_exact_after(self):
        error,calls,mutations,saved = self.exercise('rollback')
        self.assertEqual(error,'HTTPError'); self.assertEqual(len(mutations),2)
        self.assertEqual(mutations[1],self.before)
        self.assertTrue(saved['CI-real-groups-rollback-readback.json']['exact'])

    def test_wire_uses_supplied_server_fingerprint_and_one_post(self):
        result=types.SimpleNamespace(returncode=0,stdout=b'OFFLINE_TOKEN_NEVER_REAL')
        error=urllib.error.HTTPError('https://offline.invalid',412,'stale',{},None)
        with patch.object(op.subprocess,'run',return_value=result), \
             patch.object(op.urllib.request,'urlopen',side_effect=error) as wire:
            with self.assertRaises(urllib.error.HTTPError):
                op.set_metadata({'metadata':{'fingerprint':'REVIEWED_SERVER_FP'}},{'owned':'value'})
            self.assertEqual(wire.call_count,1)
            req=wire.call_args.args[0]
            self.assertEqual(req.method,'POST')
            self.assertEqual(json.loads(req.data)['fingerprint'],'REVIEWED_SERVER_FP')
            self.assertEqual(req.full_url,'https://compute.googleapis.com/compute/v1/projects/'+
                             op.PROJECT+'/zones/'+op.ZONE+'/instances/'+op.VM+'/setMetadata')


if __name__ == '__main__':
    unittest.main(verbosity=2)

```


FILE podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/CI-real-groups-metadata-safety-tests.log SHA256 c9170c7da164b325b7f4f0ca2689fd784c54b86848f2ee319f75e0eaa62e5b9f
```
test_all_activity_review_terminal_and_drift_refusals_precede_stop (__main__.MetadataSafety.test_all_activity_review_terminal_and_drift_refusals_precede_stop) ... ok
test_foreign_metadata_after_failure_is_preserved (__main__.MetadataSafety.test_foreign_metadata_after_failure_is_preserved) ... ok
test_packet_preserves_foreign_metadata_and_other_seven_members (__main__.MetadataSafety.test_packet_preserves_foreign_metadata_and_other_seven_members) ... ok
test_packet_rejects_unit_bundle_and_startup_drift (__main__.MetadataSafety.test_packet_rejects_unit_bundle_and_startup_drift) ... ok
test_positive_applies_once_then_leaves_ci_stopped (__main__.MetadataSafety.test_positive_applies_once_then_leaves_ci_stopped) ... ok
test_rollback_only_when_failed_write_matches_exact_after (__main__.MetadataSafety.test_rollback_only_when_failed_write_matches_exact_after) ... ok
test_stale_server_412_is_not_retried_or_merged (__main__.MetadataSafety.test_stale_server_412_is_not_retried_or_merged) ... ok
test_wire_uses_supplied_server_fingerprint_and_one_post (__main__.MetadataSafety.test_wire_uses_supplied_server_fingerprint_and_one_post) ... ok

----------------------------------------------------------------------
Ran 8 tests in 0.211s

OK

```


FILE podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/CI-real-groups-root-focused/root-receipt.json SHA256 8f0cb1130fab8c31b98e36ed76a6e4851cb12205a56aced2e6c7f60becdfd5bc
```
{
  "at": "2026-10-22T11:55:14.235308+00:00",
  "candidate": "c2bd2935abf1a2e40db8ab6b2f8f00d151348a03",
  "materializedOriginalFixtures": [
    {
      "path": "podcast/review/construction-cloud-2026-10-22/raw/f-cloud-specimens/PROVENANCE.json",
      "sha256": "07e65805358a6cc0ebedfd6d24372aa66be6194f42d5fde93bc22e2955408b18"
    },
    {
      "path": "podcast/review/construction-cloud-2026-10-22/raw/f-cloud-specimens/SHA256SUMS",
      "sha256": "4321392869d922bfadd41cccaf67ce9111d731398fce7cbc5f0c51e46decab00"
    },
    {
      "path": "podcast/review/construction-cloud-2026-10-22/raw/f-cloud-specimens/claude-cloud-running.json",
      "sha256": "85a7a09ddee0b5c0fa93a4fe412b9b6eb09fb0d0cd799c46d57676eb006581fd"
    },
    {
      "path": "podcast/review/construction-cloud-2026-10-22/raw/f-cloud-specimens/claude-independent-review-created.json",
      "sha256": "0761ac15232b4795047ec40104cd73500ced72d2539977b2145097e004053b80"
    },
    {
      "path": "podcast/review/construction-cloud-2026-10-22/raw/f-cloud-specimens/claude-independent-review-model-readback.json",
      "sha256": "1e709e00b9fd7f7943ae265024065bb2dbd4100c621a0db07bd782b08c77bb29"
    },
    {
      "path": "podcast/review/construction-cloud-2026-10-22/raw/f-cloud-specimens/claude-independent-review-progress.json",
      "sha256": "1e779b5fd106d60943aaf2e5d5322b2629492b7a469b87a25ce9cbf6d6ada668"
    },
    {
      "path": "podcast/review/construction-cloud-2026-10-22/raw/f-cloud-specimens/claude-independent-review-work-order.md",
      "sha256": "148a1ad26db805974659d21e164127311074866af90dc222edc4e3651e1220f1"
    },
    {
      "path": "podcast/review/construction-cloud-2026-10-22/raw/f-cloud-specimens/native-acceptance-sequencing-dispatch.json",
      "sha256": "b1f587b9471b628fb4dd48a6dcb5b7474a63a5f1625f6d0d06556679d0e48d70"
    }
  ],
  "beforeError": "narrow private copy omitted original read-only cloud specimen fixture; negative retained",
  "sourceChanges": false,
  "exit": 0,
  "elapsedSec": 2.036,
  "rawSha256": "4c54b0315cf894db5134ad3435aa0ff76a3a3c02273e3cf8e82929f2df7565cd",
  "tail": "_normalizes_only_the_plan) ... ok\ntest_duplicate_and_unsafe_changed_paths_refuse (__main__.PureBindingTests.test_duplicate_and_unsafe_changed_paths_refuse) ... ok\ntest_duplicate_nonfinite_and_bool_json_refusal (__main__.PureBindingTests.test_duplicate_nonfinite_and_bool_json_refusal) ... ok\ntest_each_plan_field_drift_refuses (__main__.PureBindingTests.test_each_plan_field_drift_refuses) ... ok\ntest_raw_plan_sha_is_distinct_from_reviewed_plan_sha (__main__.PureBindingTests.test_raw_plan_sha_is_distinct_from_reviewed_plan_sha) ... ok\ntest_restore_transaction_and_apply_separation (__main__.PureBindingTests.test_restore_transaction_and_apply_separation) ... ok\ntest_valid_private_fixture_request_binds_every_plan_field (__main__.PureBindingTests.test_valid_private_fixture_request_binds_every_plan_field) ... ok\ntest_wrong_units_refuses (__main__.PureBindingTests.test_wrong_units_refuses) ... ok\n\n----------------------------------------------------------------------\nRan 51 tests in 1.569s\n\nOK\n"
}

```


FILE podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/pi-CI-real-clear-groups-implementation/readonly-witness.py SHA256 d9c74f7c940af92fb13074d9f85f5049bd50fae8d4891a3dd5d31ef007893823
```
"""Readback and bounded cold-wake/concurrency proof helpers; no runner tokens."""
import datetime
import fcntl
import importlib.util
import json
import pathlib
import sys
import time
from zoneinfo import ZoneInfo

P = pathlib.Path(__file__).resolve().parent
B = pathlib.Path('/home/chenkuichen/.local/share/jcv-ci-control')
REPOS = {'p1': 'portfolio-dashboard', 'p2': 'jcv-agent-bridge', 'p3': 'jcv-podcast', 'p4': 'jcv-courses'}


def wake():
    spec = importlib.util.spec_from_file_location('native_witness_wake', B / 'wake.py')
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def stamp():
    return datetime.datetime.now(ZoneInfo('Asia/Taipei')).strftime('%Y-%m-%d(%a) %H:%M:%S %z')


def save(name, value):
    (P / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def gh_jobs(w, repo, run, attempt=None):
    result = []
    page = 1
    while True:
        path = f'repos/qw2811569/{repo}/actions/runs/{run}' + (f'/attempts/{attempt}' if attempt else '')
        jobs = w.run(['gh', 'api', path + f'/jobs?filter=latest&per_page=100&page={page}'])['jobs']
        result.extend(jobs)
        if len(jobs) < 100:
            return result
        page += 1


def active_jobs(w):
    result = []
    for lane, repo in REPOS.items():
        for state in ('queued', 'in_progress'):
            page = 1
            while True:
                runs = w.run(['gh', 'api', f'repos/qw2811569/{repo}/actions/runs?status={state}&per_page=100&page={page}'])['workflow_runs']
                for run in runs:
                    result.extend({'repo': repo, 'lane': lane, 'runId': run['id'], **job} for job in gh_jobs(w, repo, run['id']) if job['status'] == 'in_progress' and 'self-hosted' in job.get('labels', []))
                if len(runs) < 100:
                    break
                page += 1
    return result


def native(w):
    return {'p1': w.serial('status'), **{lane: module.serial(w, 'status') for lane, module in w.lanes.items()}}


def cold_stop(lane):
    now = datetime.datetime.now(ZoneInfo('Asia/Taipei'))
    if not datetime.datetime(2026, 10, 17, 17, 15, tzinfo=now.tzinfo) <= now < datetime.datetime(2026, 10, 17, 18, 5, tzinfo=now.tzinfo):
        raise RuntimeError('cold-wake maintenance outside authorized/safety window')
    if lane not in ('p3', 'p4', 'p2'):
        raise RuntimeError('unknown cold-wake lane')
    w = wake()
    lock = (B / 'wake.lock').open('a')
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    busy = active_jobs(w)
    # A transport/API failure must abort the quiet-window proof, not become [].
    queued = {'p1': w.demand(), **{key: module.demand(w.run) for key, module in w.lanes.items()}}
    states = native(w)
    save(lane + '-cold-before.json', {'at': stamp(), 'activeJobs': busy, 'queuedJobs': queued, 'native': states})
    if busy or any(queued.values()) or any(row['active'] for row in states.values()):
        raise RuntimeError('worker/listener/cleanup active; no stop')
    vm = w.run(w.GCLOUD + ['compute', 'instances', 'describe', w.VM, '--zone=asia-east1-b'])
    if str(vm['id']) != '955611109486997079' or vm.get('serviceAccounts'):
        raise RuntimeError('VM profile drift')
    if vm['status'] == 'RUNNING':
        save(lane + '-cold-stop-operation.json', w.run(w.GCLOUD + ['compute', 'instances', 'stop', w.VM, '--zone=asia-east1-b']))
    vm = w.run(w.GCLOUD + ['compute', 'instances', 'describe', w.VM, '--zone=asia-east1-b'])
    w.spend(vm)
    if vm['status'] != 'TERMINATED':
        raise RuntimeError('native TERMINATED not proven')
    save(lane + '-cold-stopped.json', {'at': stamp(), 'vm': vm, 'controllerReceiptOffset': (B / 'controller-receipts.jsonl').stat().st_size})
    print(lane.upper() + '_NATIVE_TERMINATED; now produce only this repo PR demand; do not manually start/register')


def sample(label):
    w = wake()
    lock = (B / 'wake.lock').open('a')
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    # One fixed status includes all service cgroup counters and host CPU/memory.
    state = w.lanes['p3'].serial(w, 'status')
    sample_at = time.monotonic()
    p1 = w.serial('status')
    row = {'at': stamp(), 'monotonic': sample_at, 'native': state, 'p1': p1}
    with (P / (label + '-resources.jsonl')).open('a') as stream:
        stream.write(json.dumps(row) + '\n')
    print(json.dumps({'at': row['at'], 'p1IdleSeconds': p1['idleSeconds'], 'units': {name: data.get('ActiveState') for name, data in state['resources'].items() if isinstance(data, dict) and 'ActiveState' in data}}))


if __name__ == '__main__':
    if sys.argv[1] == 'cold-stop':
        cold_stop(sys.argv[2])
    elif sys.argv[1] == 'sample':
        try:
            sample(sys.argv[2])
        except BlockingIOError:
            print('READ_ONLY_SAMPLE_SKIP_WAKE_LOCK_BUSY')
    else:
        raise RuntimeError('unsupported witness operation')

```
