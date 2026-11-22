#!/usr/bin/env python3
"""Read the already-submitted S-A task. Full diff can be requested only once."""
from pathlib import Path
import datetime,hashlib,json,subprocess,sys,time
OUT=Path(__file__).resolve().parent
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
CLI='/home/chenkuichen/.local/bin/codex'
TASK='task_e_6adcd9d5901483239e21b51f948497c1'
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def sha(b):return hashlib.sha256(b).hexdigest()
def save(n,x):
 with (OUT/n).open('x') as f:json.dump(x,f,ensure_ascii=False,indent=2);f.write('\n')
assert len(sys.argv)==2 and sys.argv[1] in ('status','full')
mode=sys.argv[1];stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
if mode=='status':name='status-'+stamp;argv=[CLI,'cloud','status',TASK]
else:
 assert not (OUT/'full-once-marker.json').exists(),'Full already reserved/read; no retry'
 candidates=sorted(OUT.glob('status-*.json'));last=json.loads(candidates[-1].read_text());raw=(OUT/(candidates[-1].stem+'.stdout')).read_bytes();assert raw.lstrip().startswith(b'[READY]')
 save('full-once-marker.json',{'at':now(),'task_id':TASK,'attempt':1,'automatic_retry':False,'ready_receipt':str(candidates[-1].relative_to(OUT))})
 name='s-a-native-full';argv=[CLI,'cloud','diff','--attempt','1',TASK]
started=now();tick=time.monotonic_ns();p=subprocess.Popen(argv,cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE);out,err=p.communicate()
for ext,b in [('stdout',out),('stderr',err)]:
 with (OUT/(name+'.'+ext)).open('xb') as f:f.write(b)
if mode=='full':
 with (OUT/'s-a-native-full.diff').open('xb') as f:f.write(out)
r={'started_at':started,'finished_at':now(),'elapsed_ns':str(time.monotonic_ns()-tick),'argv':argv,'cwd':str(ROOT),'pid':p.pid,'exit':p.returncode,'task_id':TASK,'stdout_bytes':len(out),'stdout_sha256':sha(out),'stderr_bytes':len(err),'stderr_sha256':sha(err),'product_apply':0,'controller_tests':0}
save(name+'.json',r)
if mode=='status':r['native_stdout']=out.decode(errors='replace');r['native_stderr']=err.decode(errors='replace')
print(json.dumps(r,ensure_ascii=False),flush=True)
