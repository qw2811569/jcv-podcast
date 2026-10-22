"""Own UUID system services only: real credentials, capabilities and sandbox proof."""
from pathlib import Path
import json
import subprocess

OUT = Path(__file__).resolve().parent
ROOT_CODE = r'''
from pathlib import Path
import datetime, grp, hashlib, json, os, pwd, stat, subprocess, time, uuid
assert os.geteuid() == 0 and os.environ.get('SUDO_UID') == '1001'
account = pwd.getpwuid(1001); group = grp.getgrgid(account.pw_gid)
base = Path('/var/lib/jcv-podcast-ci-groups-proof')
base.mkdir(mode=0o755, exist_ok=True)
assert base.lstat().st_uid == 0 and not base.lstat().st_mode & 0o022
root = base / uuid.uuid4().hex
root.mkdir(mode=0o755)
results = []
for variant in ('before', 'after'):
    job = root / variant
    job.mkdir(mode=0o700); os.chown(job, account.pw_uid, account.pw_gid)
    blocked = root / (variant+'-outside-rw')
    blocked.mkdir(mode=0o700); os.chown(blocked, account.pw_uid, account.pw_gid)
    name = 'jcv-podcast-ci-groups-'+root.name+'-'+variant+'.service'
    unit = Path('/run/systemd/system') / name
    result = job/'proof.json'
    marker = '/tmp/'+name+'.marker'
    code = '\n'.join([
        'import os,json,errno',
        'from pathlib import Path',
        'status=dict(line.split(":",1) for line in Path("/proc/self/status").read_text().splitlines() if ":" in line)',
        'proof={"uid":os.getuid(),"euid":os.geteuid(),"gid":os.getgid(),"egid":os.getegid(),"groups":os.getgroups(),"pid":os.getpid(),"caps":{k:status[k].strip() for k in ("CapInh","CapPrm","CapEff","CapBnd","CapAmb","NoNewPrivs","Cpus_allowed_list")}}',
        'try:',
        '    Path('+repr(str(blocked/'must-stay-absent'))+').write_bytes(b"must not write")',
        '    proof["outsideWriteErrno"]=None',
        'except OSError as error: proof["outsideWriteErrno"]=error.errno',
        'try:',
        '    os.stat('+repr(account.pw_dir)+')',
        '    proof["homeStatErrno"]=None',
        'except OSError as error: proof["homeStatErrno"]=error.errno',
        'Path('+repr(marker)+').write_bytes(b"private namespace only")',
        'proof["privateTmpWritten"]=True',
        'proof["cgroup"]=Path("/proc/self/cgroup").read_text()',
        'Path('+repr(str(result.with_suffix('.new')))+').write_text(json.dumps(proof))',
        'os.replace('+repr(str(result.with_suffix('.new')))+','+repr(str(result))+')',
    ])
    command = ['/usr/bin/python3','-I','-B','-c',code]
    if variant == 'after':
        command = ['/usr/bin/setpriv','--reuid='+account.pw_name,'--regid='+group.gr_name,
                   '--clear-groups','--inh-caps=-all','--ambient-caps=-all',
                   '--bounding-set=-all','--no-new-privs','--',*command]
    quote = lambda value: json.dumps(value, ensure_ascii=True).replace('%','%%').replace('$','$$')
    execution = ('!' if variant == 'after' else '') + ' '.join(quote(arg) for arg in command)
    text = '\n'.join([
        '[Unit]', 'Description=Own P3 CI groups component '+root.name,
        '[Service]', 'Type=exec', 'RemainAfterExit=yes',
        'User='+account.pw_name, 'Group='+group.gr_name, 'WorkingDirectory='+str(job),
        'ExecStart='+execution, 'NoNewPrivileges=yes', 'ProtectSystem=strict',
        'ProtectHome=yes', 'PrivateTmp=yes', 'PrivateDevices=yes', 'PrivateIPC=yes',
        'ProtectProc=invisible', 'ProcSubset=all', 'ProtectKernelTunables=yes',
        'RestrictAddressFamilies=AF_UNIX AF_INET', 'ReadWritePaths='+str(job),
        'MemoryHigh=2G', 'MemoryMax=4G', 'AllowedCPUs=6-7', 'TasksMax=4096',
        'RuntimeMaxSec=50min', 'KillMode=control-group', 'TimeoutStopSec=30',
        'SendSIGKILL=yes', 'UMask=0077', '',
    ])
    raw = text.encode(); fd = os.open(unit, os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as stream: stream.write(raw)
    (root/(variant+'.service')).write_bytes(raw)
    row = {'variant':variant, 'unit':name, 'unitSha256':hashlib.sha256(raw).hexdigest(),
           'source':text, 'scope':'local own UUID service; not installed CI runner'}
    try:
        check = subprocess.run(['/usr/bin/systemd-analyze','verify',str(unit)],capture_output=True,timeout=15)
        row['verifyExit']=check.returncode; row['verifyStderr']=check.stderr.decode()
        assert check.returncode == 0
        start = subprocess.run(['/usr/bin/systemctl','start',name],capture_output=True,timeout=15)
        row['startExit']=start.returncode;row['startStderr']=start.stderr.decode()
        assert start.returncode == 0
        end = time.monotonic()+10
        while not result.exists() and time.monotonic()<end: time.sleep(.05)
        assert result.exists()
        row['proof']=json.loads(result.read_bytes())
        row['resultOwner']=result.stat().st_uid
        status = subprocess.run(['/usr/bin/systemctl','show',name,'-p','MainPID','-p','ActiveState',
                    '-p','Result','-p','ExecMainStatus','-p','RuntimeMaxUSec','-p','ControlGroup',
                    '-p','NoNewPrivileges','-p','ProtectSystem','-p','ProtectHome','-p','PrivateTmp',
                    '-p','AllowedCPUs','-p','MemoryMax'],capture_output=True,text=True,timeout=10)
        row['loadedProperties']=status.stdout
        row['privateTmpAbsentOnHost']=not Path(marker).exists()
        row['outsideFileAbsentOnHost']=not (blocked/'must-stay-absent').exists()
        p=row['proof']
        assert (p['uid'],p['euid'],p['gid'],p['egid'])==(account.pw_uid,account.pw_uid,account.pw_gid,account.pw_gid)
        assert p['caps']['NoNewPrivs']=='1' and p['outsideWriteErrno']==30 and p['homeStatErrno'] in (2,13)
        assert row['privateTmpAbsentOnHost'] and row['outsideFileAbsentOnHost'] and row['resultOwner']==account.pw_uid
        assert all(int(p['caps'][k],16)==0 for k in ('CapInh','CapPrm','CapEff','CapAmb'))
        if variant=='before': assert p['groups']
        else: assert p['groups']==[] and int(p['caps']['CapBnd'],16)==0
        row['status']='PASS'
    except Exception as error:
        row.update(status='FAILED',errorType=type(error).__name__,error=str(error))
    finally:
        stopped = subprocess.run(['/usr/bin/systemctl','stop',name],capture_output=True,timeout=15)
        row['stopExit']=stopped.returncode
        assert hashlib.sha256(unit.read_bytes()).hexdigest()==row['unitSha256']
        unit.unlink()
        row['ownUnitFileRemoved']=not unit.exists()
        results.append(row)
        (root/(variant+'-result.json')).write_text(json.dumps(row,indent=2)+'\n')
record={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'rootOwnedProof':str(root),
        'systemd':subprocess.check_output(['/usr/bin/systemctl','--version'],text=True).splitlines()[0],
        'rows':results,'scope':'real local credential/capability/sandbox component only; no CI VM, metadata, source or other service changed'}
print(json.dumps(record))
'''
result = subprocess.run(['sudo','-n','/usr/bin/python3','-I','-B','-'],input=ROOT_CODE.encode(),capture_output=True,timeout=90)
if result.returncode:
    print(result.stderr.decode(errors='replace'))
    raise SystemExit(result.returncode)
record = json.loads(result.stdout)
with (OUT/'CI-real-groups-private-component.json').open('x') as stream:
    json.dump(record,stream,indent=2)
    stream.write('\n')
print(json.dumps({k:v for k,v in record.items() if k!='rows'} | {'rows':[{k:r.get(k) for k in ('variant','unit','status','error','proof','stopExit','ownUnitFileRemoved')} for r in record['rows']]}))
assert all(row['status']=='PASS' for row in record['rows'])
