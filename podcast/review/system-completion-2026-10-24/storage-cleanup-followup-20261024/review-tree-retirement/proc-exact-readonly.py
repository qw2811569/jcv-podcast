from pathlib import Path
import os,json,datetime
T=['/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r4-review-20261024','/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-fresh-s1-review-20261024']
base=Path(__file__).parent;known=set(json.loads((base/'process-snapshot.json').read_text())['own_process_chain']);pid=os.getpid()
while pid>0 and pid not in known:
 known.add(pid)
 try:pid=int(Path(f'/proc/{pid}/stat').read_text().rsplit(')',1)[1].split()[1])
 except (OSError,ValueError,IndexError):break
out={'scope':'privileged read-only exact two prefixes; no raw argv/env values retained','euid':os.geteuid(),'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'observed_pids':0,'read_counts':{},'permission_denied':{},'vanished':{},'external_matches':[],'known_current_audit_matches':[],'live_argv_input_matches':[]}
def matches(s):return [t for t in T if t in s]
for p in Path('/proc').iterdir():
 if not p.name.isdigit():continue
 pid=int(p.name);out['observed_pids']+=1;found=[]
 def check(c,v):
  out['read_counts'][c]=out['read_counts'].get(c,0)+1;m=matches(v)
  if m:found.append({'field':c,'target_prefixes':m})
 for c in ['cwd','root','exe','cmdline','environ','maps','fd']:
  try:
   if c in ['cwd','root','exe']:check(c,os.readlink(p/c))
   elif c=='fd':
    for fd in (p/c).iterdir():
     try:check(c,os.readlink(fd))
     except OSError:pass
   else:
    raw=(p/c).read_bytes();check(c,os.fsdecode(raw))
    if c=='environ' and found and found[-1]['field']==c:found[-1]['env_keys_only']=[os.fsdecode(s.split(b'=',1)[0]) for s in raw.split(b'\0') if b'=' in s and matches(os.fsdecode(s))]
    if c=='cmdline' and pid not in known:
     for arg in raw.split(b'\0'):
      f=Path(os.fsdecode(arg))
      if arg and f.is_absolute() and f.suffix in ['.json','.md','.py','.sh','.mjs','.yaml','.yml']:
       try:
        if f.is_file() and f.stat().st_size<1000000:
         m=matches(f.read_text(errors='replace'))
         if m:out['live_argv_input_matches'].append({'pid':pid,'argument_file':str(f),'target_prefixes':m})
       except OSError:pass
  except PermissionError:out['permission_denied'][c]=out['permission_denied'].get(c,0)+1
  except OSError:out['vanished'][c]=out['vanished'].get(c,0)+1
 if found:out['known_current_audit_matches' if pid in known else 'external_matches'].append({'pid':pid,'fields':found})
print(json.dumps(out,ensure_ascii=False,indent=2))
