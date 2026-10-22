"""Bounded read-only P3 preflight on on-demand staging; always final-stop."""
from pathlib import Path
import subprocess, json, datetime, time, tempfile, shlex, os, signal
OUT=Path(__file__).resolve().parent
TARGET=['--project=jcv-code-dev-20261005','--zone=asia-east1-b']
EVENTS=[]
REDACT='/home/chenkuichen/app/test/scripts/redact-secrets-stream.sh'
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def call(label, cmd, timeout=90):
    p=subprocess.Popen(cmd,stdout=subprocess.PIPE,stderr=subprocess.PIPE,start_new_session=True)
    try:stdout,stderr=p.communicate(timeout=timeout);timedout=False
    except subprocess.TimeoutExpired:
        os.killpg(p.pid,signal.SIGTERM)
        try:stdout,stderr=p.communicate(timeout=4)
        except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);stdout,stderr=p.communicate()
        timedout=True
    def redact(value):return subprocess.run(['bash',REDACT],input=value,stdout=subprocess.PIPE,check=True).stdout.decode(errors='replace')
    row={'at':now(),'label':label,'exit':p.returncode,'timeout':timedout,'stdout':redact(stdout),'stderr':redact(stderr)}
    EVENTS.append(row)
    with (OUT/'staging-m1-direct-window-events.jsonl').open('a') as stream:stream.write(json.dumps(row)+'\n')
    print(json.dumps({'at':row['at'],'label':label,'exit':row['exit'],'timeout':timedout}),flush=True)
    return row
DESCRIBE=['gcloud','compute','instances','describe','jcv-staging',*TARGET,'--format=json(name,id,status,machineType,networkInterfaces)']
started=False
result={'at':now(),'route':'existing developer public /32 direct SSH','scope':'staging P3 nonloading GetUnit/selected SHA pins only; no deploy or capture baseline','formal':False,'VMStartedByThisWindow':False}
REMOTE=r'''
import os,pwd,socket,subprocess,json,datetime,re,urllib.request
http=urllib.request.build_opener(urllib.request.ProxyHandler({}))
r={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'tier':'STAGING_READONLY_NONLOADING_M1','hostname':socket.getfqdn(),'loginUid':os.getuid(),'managerMutationRequested':False}
try:
    for field,path in [('instanceId','instance/id'),('instanceName','instance/name'),('project','project/project-id')]:
        q=urllib.request.Request('http://169.254.169.254/computeMetadata/v1/'+path,headers={'Metadata-Flavor':'Google'})
        with http.open(q,timeout=3) as s:r[field]=s.read().decode()
    assert r['instanceId']=='3948745368206475401' and r['instanceName']=='jcv-staging' and r['project']=='jcv-code-dev-20261005'
    owner=pwd.getpwnam('chenkuichen');r['owner']={'name':owner.pw_name,'uid':owner.pw_uid,'gid':owner.pw_gid};assert owner.pw_uid>0 and owner.pw_gid>0
    cmd=['sudo','-n','setpriv','--reuid='+str(owner.pw_uid),'--regid='+str(owner.pw_gid),'--clear-groups','/usr/bin/busctl','--address=unix:path=/run/user/%d/bus'%owner.pw_uid,'--json=short']
    name='jcv-podcast@friday-cards-deadline.service';p=subprocess.run(cmd+['call','org.freedesktop.systemd1','/org/freedesktop/systemd1','org.freedesktop.systemd1.Manager','GetUnit','s',name],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,timeout=8)
    r['GetUnit']={'name':name,'exit':p.returncode,'stdout':p.stdout,'stderr':p.stderr}
    if p.returncode==0:
        value=json.loads(p.stdout);path=value['data'][0];assert re.fullmatch('/org/freedesktop/systemd1/unit/[A-Za-z0-9_]+',path)
        p=subprocess.run(cmd+['get-property','org.freedesktop.systemd1',path,'org.freedesktop.systemd1.Service','Environment'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,timeout=8)
        r['loadedPinReadExit']=p.returncode
        if p.returncode==0:
            env=json.loads(p.stdout)['data'];pins={}
            for text in env:
                key,sep,value=text.partition('=')
                if key in ['PODCAST_VM_MANIFEST_SHA256','PODCAST_VM_CONFIG_SHA256'] and sep and re.fullmatch('[a-f0-9]{64}',value):pins[key]=value
            r['selectedLoadedShaPins']=pins
    from pathlib import Path
    timer='jcv-podcast-friday-cards-deadline.timer'
    r['NFragmentLexists']={str(Path(parent)/timer):os.path.lexists(Path(parent)/timer) for parent in [owner.pw_dir+'/.config/systemd/user','/etc/systemd/user','/usr/lib/systemd/user']}
    p=subprocess.run(['systemd','--version'],capture_output=True,text=True);r['systemdVersion']=p.stdout.splitlines()[0]
except Exception as e:r['readErrorType']=type(e).__name__
print(json.dumps(r))
'''
try:
    context=call('shared-context-check',['python3','/home/chenkuichen/.config/jcv-development/shared-context.py','check'],30)
    doc=json.loads(context['stdout']);assert context['exit']==0 and doc['status']=='PASS'
    import urllib.request
    http=urllib.request.build_opener(urllib.request.ProxyHandler({}))
    req=urllib.request.Request('http://169.254.169.254/computeMetadata/v1/instance/network-interfaces/0/access-configs/0/external-ip',headers={'Metadata-Flavor':'Google'})
    with http.open(req,timeout=3) as source_response:source_ip=source_response.read().decode()
    policy=json.loads((OUT/'staging-m1-effective-firewalls.json').read_text())
    allowed=[r for r in policy['effective']['firewalls'] if r.get('name')=='jcv-staging-ssh' and not r.get('disabled')]
    assert len(allowed)==1 and source_ip+'/32' in allowed[0]['sourceRanges']
    result['sourceExternalIP']=source_ip
    before=call('before',DESCRIBE,35);b=json.loads(before['stdout']);result['before']=b
    assert before['exit']==0 and b['id']=='3948745368206475401' and b['status']=='TERMINATED'
    start=call('start',['gcloud','compute','instances','start','jcv-staging',*TARGET,'--quiet','--format=json'],90)
    assert start['exit']==0
    started=True;result['VMStartedByThisWindow']=True
    with tempfile.TemporaryDirectory(prefix='p3-staging-m1-key-',dir='/dev/shm') as d:
        key=Path(d)/'ephemeral'
        cmd=['gcloud','compute','ssh','jcv-staging',*TARGET,'--quiet','--ssh-key-file='+str(key),'--ssh-key-expire-after=5m','--strict-host-key-checking=yes','--ssh-flag=-oBatchMode=yes','--ssh-flag=-oConnectTimeout=15','--ssh-flag=-oConnectionAttempts=1','--command=python3 -I -B -c '+shlex.quote(REMOTE)]
        row=call('read-only-ssh',cmd,65)
        result['readExit']=row['exit']
        if row['exit']==0:
            try:result['observation']=json.loads(row['stdout'].splitlines()[-1])
            except ValueError:result['observationParseFailed']=True
    result['ephemeralLocalKeyDirectoryRemoved']=True
except Exception as e:
    result['errorType']=type(e).__name__
finally:
    if started:
        result['stopExit']=call('final-stop',['gcloud','compute','instances','stop','jcv-staging',*TARGET,'--quiet','--format=json'],90)['exit']
        final=call('final-readback',DESCRIBE,35)
        try:result['final']=json.loads(final['stdout'])
        except ValueError:pass
    result['atEnd']=now();result['events']=EVENTS
    result['finalStopped']=result.get('final',{}).get('status')=='TERMINATED' if started else None
    (OUT/'staging-m1-direct-window-receipt.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps({k:v for k,v in result.items() if k!='events'}),flush=True)
raise SystemExit(0 if started and result.get('finalStopped') and result.get('readExit')==0 else 1)
