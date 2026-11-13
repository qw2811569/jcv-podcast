import datetime
import json
import os
import pathlib
import re
import subprocess
import urllib.request

TZ = datetime.timezone(datetime.timedelta(hours=8))
ROOT = pathlib.Path('/home/chenkuichen/app/jcv-podcast/podcast')
def time_label(ts):
    return datetime.datetime.fromtimestamp(ts, TZ).strftime('%Y-%m-%d(%a) %H:%M:%S %Z')
def clean(s):
    s = re.sub(r'https?://\S+', '<URL>', s)
    s = re.sub(r'(?i)(token|secret|password|pin|cookie|authorization|api.key)\s*[:=]\s*\S+', r'\1=<REDACTED>', s)
    return s[-1200:]
def command(args):
    try:
        x = subprocess.run(args, text=True, capture_output=True, timeout=15)
        return {'exit': x.returncode, 'out': clean(x.stdout), 'err': clean(x.stderr)}
    except Exception as e:
        return {'error': str(e)}
def user_cmd(args):
    return command(['runuser', '-u', 'chenkuichen', '--', 'env', 'XDG_RUNTIME_DIR=/run/user/1001', 'DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1001/bus'] + args)
def metadata(key):
    u = 'http://metadata.google.internal/computeMetadata/v1/' + key
    req = urllib.request.Request(u, headers={'Metadata-Flavor': 'Google'})
    with urllib.request.urlopen(req, timeout=3) as r:
        return r.read().decode()
out = {'at': time_label(datetime.datetime.now().timestamp()), 'identity': {k:metadata(k) for k in ('instance/name','instance/id','project/project-id')}, 'units': {}, 'files': []}
if out['identity'] != {'instance/name':'jcv-dev','instance/id':'6713727124463636319','project/project-id':'jcv-dev-joyce-20260605'}:
    raise SystemExit('FORMAL_IDENTITY_MISMATCH')
for lane in ('postclose','author','cards','recording-deadline'):
    for suffix in ('timer','service'):
        unit = f'jcv-podcast-{lane}.timer' if suffix == 'timer' else f'jcv-podcast@{lane}.service'
        out['units'][unit] = user_cmd(['systemctl','--user','show',unit,'--no-pager','--property=LoadState,ActiveState,SubState,Result,ExecMainStatus,ExecMainStartTimestamp,ExecMainExitTimestamp,ActiveEnterTimestamp,InactiveEnterTimestamp,LastTriggerUSec,NextElapseUSecRealtime'])
    out['units'][f'{lane}:journal'] = user_cmd(['journalctl','--user','-u',f'jcv-podcast@{lane}.service','--since','2026-10-30 00:00:00','-n','16','--no-pager','--output=short-iso'])
    for suffix in ('out','err'):
        p=ROOT/'data/vm-runtime/logs'/f'{lane}.{suffix}.log'
        if p.is_file():
            with p.open('rb') as f:
                f.seek(max(0,p.stat().st_size-18000))
                lines=f.read().decode('utf-8','replace').splitlines()
            out['units'][f'{lane}:{suffix}_tail']=[clean(s) for s in lines[-18:]]
ep=ROOT/'ep68'
out['ep_exists']=ep.is_dir()
if ep.is_dir():
    for base,dirs,files in os.walk(ep):
        dirs[:]=[d for d in dirs if not d.startswith('.')]
        for name in files:
            p=pathlib.Path(base)/name
            st=p.stat()
            out['files'].append({'path':str(p.relative_to(ROOT)),'mtime':time_label(st.st_mtime),'bytes':st.st_size})
out['files'].sort(key=lambda x:x['path'])
out['postclose_evidence']={}
for rel in ('.tmp/post-close/2026-10-29.log','.tmp/post-close/2026-10-30.log','.tmp/post-close/latest.json','data/vm-runtime/postclose/latest.json','data/vm-runtime/logs/postclose.err.log','data/vm-runtime/logs/cards.err.log'):
    p=ROOT/rel
    if p.is_file():
        with p.open('rb') as f:
            f.seek(max(0,p.stat().st_size-16000))
            lines=f.read().decode('utf-8','replace').splitlines()
        out['postclose_evidence'][rel]={'mtime':time_label(p.stat().st_mtime),'bytes':p.stat().st_size,'tail':[clean(s) for s in lines[-35:]]}
print(json.dumps(out,ensure_ascii=False))
